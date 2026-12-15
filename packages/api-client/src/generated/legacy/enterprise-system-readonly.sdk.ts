/* eslint-disable */
/**
 * Auto-generated callable SDK from contracts/openapi/legacy/enterprise-system-readonly.json by @swhi/api-client.
 * Do not edit manually. Run "pnpm api:types:generate" to regenerate.
 */
import type { components, operations, paths } from "./enterprise-system-readonly.js";
import { createRuoYiTransport, type RuoYiCallOptions, type RuoYiTransport, type RuoYiTransportOptions } from "../../legacy/transport.js";

export type { components, operations, paths };

export type DeptUserTreeSelectVo = components['schemas']["DeptUserTreeSelectVo"];
export type LoginUser = components['schemas']["LoginUser"];
export type PageDataVoSysDeptVo = components['schemas']["PageDataVoSysDeptVo"];
export type PageDataVoSysDictDataVo = components['schemas']["PageDataVoSysDictDataVo"];
export type PageDataVoSysDictTypeVo = components['schemas']["PageDataVoSysDictTypeVo"];
export type PageDataVoSysUserVo = components['schemas']["PageDataVoSysUserVo"];
export type PageQuery = components['schemas']["PageQuery"];
export type ProfileVo = components['schemas']["ProfileVo"];
export type RInteger = components['schemas']["RInteger"];
export type RListDeptUserTreeSelectVo = components['schemas']["RListDeptUserTreeSelectVo"];
export type RListSysDeptAndUserVo = components['schemas']["RListSysDeptAndUserVo"];
export type RListSysDeptVo = components['schemas']["RListSysDeptVo"];
export type RListSysDictDataVo = components['schemas']["RListSysDictDataVo"];
export type RListSysDictTypeVo = components['schemas']["RListSysDictTypeVo"];
export type RListSysUserVo = components['schemas']["RListSysUserVo"];
export type RListTreeString = components['schemas']["RListTreeString"];
export type RLoginUser = components['schemas']["RLoginUser"];
export type RProfileVo = components['schemas']["RProfileVo"];
export type RSysDeptVo = components['schemas']["RSysDeptVo"];
export type RSysDictDataVo = components['schemas']["RSysDictDataVo"];
export type RSysDictTypeVo = components['schemas']["RSysDictTypeVo"];
export type RSysUserInfoVo = components['schemas']["RSysUserInfoVo"];
export type RUserInfoVo = components['schemas']["RUserInfoVo"];
export type RoleDTO = components['schemas']["RoleDTO"];
export type SysApplicationVo = components['schemas']["SysApplicationVo"];
export type SysDeptAndUserVo = components['schemas']["SysDeptAndUserVo"];
export type SysDeptBo = components['schemas']["SysDeptBo"];
export type SysDeptVo = components['schemas']["SysDeptVo"];
export type SysDictDataBo = components['schemas']["SysDictDataBo"];
export type SysDictDataVo = components['schemas']["SysDictDataVo"];
export type SysDictTypeBo = components['schemas']["SysDictTypeBo"];
export type SysDictTypeVo = components['schemas']["SysDictTypeVo"];
export type SysMenuVo = components['schemas']["SysMenuVo"];
export type SysPostVo = components['schemas']["SysPostVo"];
export type SysRoleVo = components['schemas']["SysRoleVo"];
export type SysUserBo = components['schemas']["SysUserBo"];
export type SysUserInfoVo = components['schemas']["SysUserInfoVo"];
export type SysUserTreeVo = components['schemas']["SysUserTreeVo"];
export type SysUserVo = components['schemas']["SysUserVo"];
export type TreeNodeConfig = components['schemas']["TreeNodeConfig"];
export type TreeString = components['schemas']["TreeString"];
export type UserInfoVo = components['schemas']["UserInfoVo"];
export type UserRoleBidBo = components['schemas']["UserRoleBidBo"];
export type WbsBidOptionVo = components['schemas']["WbsBidOptionVo"];

export function createEnterpriseSystemSdk(
  transportOrOptions: RuoYiTransport<paths> | RuoYiTransportOptions = {}
) {
  const transport: RuoYiTransport<paths> =
    'client' in transportOrOptions && 'data' in transportOrOptions
      ? transportOrOptions
      : createRuoYiTransport<paths>(transportOrOptions);

  return {
    /** Underlying RuoYi transport (access `.client` or `.csrf` as escape hatch). */
    transport,
    dept: {
      /** 根据部门编号获取详细信息 (GET /system/dept/{deptId}) */
      byDeptId: (params: NonNullable<paths["/api/v1/ext/system/dept/{deptId}"]["get"]['parameters']['path']>, options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RSysDeptVo"]['data']>>("get", "/api/v1/ext/system/dept/{deptId}", { params: { path: params } }, options),
      /** 获取部门用户树 (GET /system/dept/getDeptAndUserTree) */
      getDeptAndUserTree: (options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListSysDeptAndUserVo"]['data']>[number]>("get", "/api/v1/ext/system/dept/getDeptAndUserTree", undefined, options),
      /** 将部门表和用户表合并成一棵树形结构返回给前端 (GET /system/dept/getDeptUserSelectTree) */
      getDeptUserSelectTree: (options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListDeptUserTreeSelectVo"]['data']>[number]>("get", "/api/v1/ext/system/dept/getDeptUserSelectTree", undefined, options),
      /** 通过当前登录者用户信息中的部门ID，将部门表和用户表合并成一棵树形结构返回给前端 (GET /system/dept/getDeptUserSelectTreeByLonginUserInfoDept) */
      getDeptUserSelectTreeByLonginUserInfoDept: (query?: NonNullable<paths["/api/v1/ext/system/dept/getDeptUserSelectTreeByLonginUserInfoDept"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListDeptUserTreeSelectVo"]['data']>[number]>("get", "/api/v1/ext/system/dept/getDeptUserSelectTreeByLonginUserInfoDept", query !== undefined ? { params: { query } } : undefined, options),
      /** 获取部门列表 (GET /system/dept/list) */
      list: (query: NonNullable<paths["/api/v1/ext/system/dept/list"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoSysDeptVo"]['rows']>[number]>("get", "/api/v1/ext/system/dept/list", { params: { query } }, options),
      /** 查询部门列表（排除节点） (GET /system/dept/list/exclude/{deptId}) */
      listExcludeByDeptId: (params: NonNullable<paths["/api/v1/ext/system/dept/list/exclude/{deptId}"]["get"]['parameters']['path']>, options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListSysDeptVo"]['data']>[number]>("get", "/api/v1/ext/system/dept/list/exclude/{deptId}", { params: { path: params } }, options),
    },
    dict: {
      /** 查询字典数据详细 (GET /system/dict/data/{dictCode}) */
      dataByDictCode: (params: NonNullable<paths["/api/v1/ext/system/dict/data/{dictCode}"]["get"]['parameters']['path']>, options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RSysDictDataVo"]['data']>>("get", "/api/v1/ext/system/dict/data/{dictCode}", { params: { path: params } }, options),
      /** 查询字典数据列表 (GET /system/dict/data/list) */
      dataList: (query: NonNullable<paths["/api/v1/ext/system/dict/data/list"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoSysDictDataVo"]['rows']>[number]>("get", "/api/v1/ext/system/dict/data/list", { params: { query } }, options),
      /** 根据字典类型查询字典数据信息 (GET /system/dict/data/type/{dictType}) */
      dataTypeByDictType: (params: NonNullable<paths["/api/v1/ext/system/dict/data/type/{dictType}"]["get"]['parameters']['path']>, options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListSysDictDataVo"]['data']>[number]>("get", "/api/v1/ext/system/dict/data/type/{dictType}", { params: { path: params } }, options),
      /** 查询字典类型详细 (GET /system/dict/type/{dictId}) */
      typeByDictId: (params: NonNullable<paths["/api/v1/ext/system/dict/type/{dictId}"]["get"]['parameters']['path']>, options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RSysDictTypeVo"]['data']>>("get", "/api/v1/ext/system/dict/type/{dictId}", { params: { path: params } }, options),
      /** 查询字典类型列表 (GET /system/dict/type/list) */
      typeList: (query: NonNullable<paths["/api/v1/ext/system/dict/type/list"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoSysDictTypeVo"]['rows']>[number]>("get", "/api/v1/ext/system/dict/type/list", { params: { query } }, options),
      /** 获取字典选择框列表 (GET /system/dict/type/optionselect) */
      typeOptionselect: (options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListSysDictTypeVo"]['data']>[number]>("get", "/api/v1/ext/system/dict/type/optionselect", undefined, options),
    },
    user: {
      /** 根据用户编号获取授权角色 (GET /system/user/authRole/{userId}) */
      authRoleByUserId: (input: { path: NonNullable<paths["/api/v1/ext/system/user/authRole/{userId}"]["get"]['parameters']['path']>; header: NonNullable<paths["/api/v1/ext/system/user/authRole/{userId}"]["get"]['parameters']['header']> }, options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RSysUserInfoVo"]['data']>>("get", "/api/v1/ext/system/user/authRole/{userId}", { params: { ...(input?.path !== undefined ? { path: input.path } : {}), ...(input?.header !== undefined ? { header: input.header } : {}) } }, options),
      /** 根据用户编号获取详细信息 (GET /system/user/{userId}) */
      byUserId: (params: NonNullable<paths["/api/v1/ext/system/user/{userId}"]["get"]['parameters']['path']>, options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RSysUserInfoVo"]['data']>>("get", "/api/v1/ext/system/user/{userId}", { params: { path: params } }, options),
      /** 获取部门树列表 (GET /system/user/deptTree) */
      deptTree: (query: NonNullable<paths["/api/v1/ext/system/user/deptTree"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListTreeString"]['data']>[number]>("get", "/api/v1/ext/system/user/deptTree", { params: { query } }, options),
      /** 获取部门树列表-开放接口 (GET /system/user/deptTree/{appId}) */
      deptTreeByAppId: (params: NonNullable<paths["/api/v1/ext/system/user/deptTree/{appId}"]["get"]['parameters']['path']>, options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListTreeString"]['data']>[number]>("get", "/api/v1/ext/system/user/deptTree/{appId}", { params: { path: params } }, options),
      /** 获取用户信息 (GET /system/user/getInfo) */
      getInfo: (options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RUserInfoVo"]['data']>>("get", "/api/v1/ext/system/user/getInfo", undefined, options),
      /** 根据用户id 组件用户登陆信息对象 (GET /system/user/getLoginInfo) */
      getLoginInfo: (query: NonNullable<paths["/api/v1/ext/system/user/getLoginInfo"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RLoginUser"]['data']>>("get", "/api/v1/ext/system/user/getLoginInfo", { params: { query } }, options),
      /** 获取某部门所有用户的信息（不包含子公司、子部门） (GET /system/user/getUserListByDeptId) */
      getUserListByDeptId: (query: NonNullable<paths["/api/v1/ext/system/user/getUserListByDeptId"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListSysUserVo"]['data']>[number]>("get", "/api/v1/ext/system/user/getUserListByDeptId", { params: { query } }, options),
      /** 查询特定userName是否已存在 — 存在返回1，不存在返回0 (GET /system/user/isUserNameExist) */
      isUserNameExist: (query: NonNullable<paths["/api/v1/ext/system/user/isUserNameExist"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RInteger"]['data']>>("get", "/api/v1/ext/system/user/isUserNameExist", { params: { query } }, options),
      /** 获取用户列表 (GET /system/user/list) */
      list: (query: NonNullable<paths["/api/v1/ext/system/user/list"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoSysUserVo"]['rows']>[number]>("get", "/api/v1/ext/system/user/list", { params: { query } }, options),
      /** 获取部门下的所有用户信息 (GET /system/user/list/dept/{deptId}) */
      listDeptByDeptId: (params: NonNullable<paths["/api/v1/ext/system/user/list/dept/{deptId}"]["get"]['parameters']['path']>, options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListSysUserVo"]['data']>[number]>("get", "/api/v1/ext/system/user/list/dept/{deptId}", { params: { path: params } }, options),
      /** 个人信息 此处获取所有的信息,不区分应用 (GET /system/user/profile) */
      profile: (options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RProfileVo"]['data']>>("get", "/api/v1/ext/system/user/profile", undefined, options),
    },
  };
}

export type EnterpriseSystemSdk = ReturnType<typeof createEnterpriseSystemSdk>;
