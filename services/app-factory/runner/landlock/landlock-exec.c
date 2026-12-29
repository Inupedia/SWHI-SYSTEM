// Restrict one DSH runtime process to its own job paths using Landlock.
// The trusted Runner server starts each DSH child through this exec shim, so
// the model-generated shell (and all descendants) cannot read another job's
// workspace, dsh-home or artifacts even though they share a container user.
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <linux/landlock.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/prctl.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <unistd.h>

#ifndef SYS_landlock_create_ruleset
#define SYS_landlock_create_ruleset 444
#define SYS_landlock_add_rule 445
#define SYS_landlock_restrict_self 446
#endif

#define FS_EXECUTE (1ULL << 0)
#define FS_READ_FILE (1ULL << 2)
#define FS_READ_DIR (1ULL << 3)
#define FS_WRITE_FILE (1ULL << 1)
#define FS_REMOVE_DIR (1ULL << 4)
#define FS_REMOVE_FILE (1ULL << 5)
#define FS_MAKE_DIR (1ULL << 7)
#define FS_MAKE_REG (1ULL << 8)
#define FS_MAKE_SYM (1ULL << 12)
#define FS_REFER (1ULL << 13)
#define FS_TRUNCATE (1ULL << 14)

static struct landlock_path_beneath_attr path_attr;

static int add_path(int ruleset_fd, const char *path, uint64_t access) {
  if (path == NULL || path[0] == '\0') return 0;
  int fd = open(path, O_PATH | O_CLOEXEC);
  if (fd < 0) {
    fprintf(stderr, "landlock: required allowlist path unavailable: %s: %s\n", path,
            strerror(errno));
    return -1;
  }
  struct stat path_stat;
  if (fstat(fd, &path_stat) != 0) {
    fprintf(stderr, "landlock: cannot inspect allowlist path: %s: %s\n", path,
            strerror(errno));
    close(fd);
    return -1;
  }
  // READ_DIR is valid only for directories. Trusted evidence often grants
  // access to one immutable file, which must not make the whole directory
  // readable just to satisfy the Landlock rule type.
  if (!S_ISDIR(path_stat.st_mode)) access &= ~FS_READ_DIR;
  path_attr.allowed_access = access;
  path_attr.parent_fd = fd;
  int rc = (int)syscall(SYS_landlock_add_rule, ruleset_fd, LANDLOCK_RULE_PATH_BENEATH,
                        &path_attr, 0);
  if (rc != 0) {
    fprintf(stderr, "landlock: cannot allow path %s: %s\n", path, strerror(errno));
  }
  close(fd);
  return rc;
}

static int add_list(int ruleset_fd, const char *list, uint64_t access) {
  char *copy = strdup(list == NULL ? "" : list);
  if (copy == NULL) return -1;
  int status = 0;
  char *save = NULL;
  for (char *part = strtok_r(copy, ":", &save); part != NULL;
       part = strtok_r(NULL, ":", &save)) {
    if (add_path(ruleset_fd, part, access) != 0) {
      status = -1;
      break;
    }
  }
  free(copy);
  return status;
}

int main(int argc, char **argv) {
  if (argc < 2) {
    fprintf(stderr, "landlock-exec: missing command\n");
    return 126;
  }
  int abi = (int)syscall(SYS_landlock_create_ruleset, NULL, 0,
                         LANDLOCK_CREATE_RULESET_VERSION);
  if (abi < 1) {
    fprintf(stderr, "landlock-exec: Landlock unavailable: %s\n", strerror(errno));
    return 126;
  }
  uint64_t handled = (1ULL << 13) - 1; // ABI1 rights
  if (abi >= 2) handled |= FS_REFER;
  if (abi >= 3) handled |= FS_TRUNCATE;

  struct landlock_ruleset_attr ruleset_attr;
  memset(&ruleset_attr, 0, sizeof(ruleset_attr));
  ruleset_attr.handled_access_fs = handled;
  int ruleset_fd = (int)syscall(SYS_landlock_create_ruleset, &ruleset_attr,
                                sizeof(ruleset_attr), 0);
  if (ruleset_fd < 0) {
    fprintf(stderr, "landlock-exec: create ruleset failed: %s\n", strerror(errno));
    return 126;
  }

  const uint64_t ro = FS_EXECUTE | FS_READ_FILE | FS_READ_DIR;
  uint64_t rw = FS_EXECUTE | FS_READ_FILE | FS_READ_DIR | FS_WRITE_FILE |
                FS_REMOVE_DIR | FS_REMOVE_FILE | FS_MAKE_DIR | FS_MAKE_REG |
                FS_MAKE_SYM;
  if (abi >= 2) rw |= FS_REFER;
  if (abi >= 3) rw |= FS_TRUNCATE;

  if (add_list(ruleset_fd, getenv("FACTORY_LANDLOCK_RO"), ro) != 0 ||
      add_list(ruleset_fd, getenv("FACTORY_LANDLOCK_RW"), rw) != 0) {
    close(ruleset_fd);
    return 126;
  }

  if (prctl(PR_SET_DUMPABLE, 0, 0, 0, 0) != 0) {
    fprintf(stderr, "landlock-exec: set non-dumpable failed: %s\n", strerror(errno));
    return 126;
  }
  if (prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) != 0) {
    fprintf(stderr, "landlock-exec: no_new_privs failed: %s\n", strerror(errno));
    return 126;
  }
  if (syscall(SYS_landlock_restrict_self, ruleset_fd, 0) != 0) {
    fprintf(stderr, "landlock-exec: restrict_self failed: %s\n", strerror(errno));
    return 126;
  }
  close(ruleset_fd);
  execvp(argv[1], &argv[1]);
  fprintf(stderr, "landlock-exec: exec failed: %s\n", strerror(errno));
  return 127;
}
