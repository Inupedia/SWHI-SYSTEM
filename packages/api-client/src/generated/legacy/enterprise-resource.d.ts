/* eslint-disable */
/**
 * Auto-generated from contracts/openapi/legacy/enterprise-resource.json by @swhi/api-client.
 * Do not edit manually. Run "pnpm api:types:generate" to regenerate.
 */
export interface paths {
    "/api/v1/ext/resource/oss/{ossIds}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * 删除OSS对象存储
         * @description 删除OSS对象存储
         */
        delete: operations["remove"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/resource/oss/download/{ossId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 下载OSS对象存储
         * @description 下载OSS对象存储
         */
        get: operations["download"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/resource/oss/getOssByurl": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 通过url地址 获取字节数组
         * @description 通过url地址 获取字节数组
         */
        get: operations["getOssByurl"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/resource/oss/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 查询OSS对象存储列表
         * @description 查询OSS对象存储列表
         */
        get: operations["list_1"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/resource/oss/listByIds/{ossIds}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 查询OSS对象基于id串
         * @description 查询OSS对象基于id串
         */
        get: operations["listByIds"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/resource/oss/partitioningFile/checkRepeat": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 分片上传 - 检查分片文件是否重复上传
         * @description 分片上传 - 检查分片文件是否重复上传
         */
        get: operations["checkRepeat"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/resource/oss/partitioningFile/merge": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 分片上传 - 合并分片
         * @description 分片上传 - 合并分片
         */
        get: operations["merge"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/resource/oss/partitioningFile/uploadFile": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 分片上传 - 文件上传
         * @description 分片上传 - 文件上传
         */
        post: operations["uploadFile"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/resource/oss/queryListByIds": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 查询OSS对象基于id串
         * @description 查询OSS对象基于id串
         */
        get: operations["queryListByIds"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/resource/oss/upload": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 上传OSS对象存储
         * @description 上传OSS对象存储
         */
        post: operations["upload"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/resource/oss/uploadByByte": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 文件上传 byte
         * @description 文件上传 byte
         */
        post: operations["upload_1"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/resource/oss/uploadByPath": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 上传OSS对象存储(自定义路径)
         * @description 上传OSS对象存储(自定义路径)
         */
        post: operations["uploadByPath"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        ChunkFileVo: {
            /** @description 已上传的分片索引 */
            set?: number[];
            /** @description 当前分片上传任务id */
            uploadId?: string;
        };
        /** @description 表格分页数据对象 */
        PageDataVoSysOssVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /**
             * Format: int32
             * @description 当前页
             */
            current?: number;
            /** @description 消息内容 */
            msg?: string;
            /** @description 列表数据 */
            rows?: components["schemas"]["SysOssVo"][];
            /**
             * Format: int32
             * @description 每页大小
             */
            size?: number;
            /**
             * Format: int32
             * @description 总记录数
             */
            total?: number;
        };
        /** @description 分页查询实体类 */
        PageQuery: {
            /** @description 排序的方向desc或者asc */
            isAsc?: string;
            /** @description 排序列 */
            orderByColumn?: string;
            /**
             * Format: int32
             * @description 当前页数
             *      <p>如果pageSize和pageNum都不传，则返回前‌2147483647条记录（多数情况下等于全量查询）
             */
            pageNum?: number;
            /**
             * Format: int32
             * @description 分页大小
             *      <p>如果pageSize和pageNum都不传，则返回前‌2147483647条记录（多数情况下等于全量查询）
             */
            pageSize?: number;
        };
        PartitioningFileBo: {
            /**
             * Format: int32
             * @description 当前分片索引
             */
            chunkIndex: number;
            contentType?: string;
            /** @description 文件原始名称 */
            fileName: string;
            /** @description 文件md5 */
            md5: string;
            /**
             * Format: int32
             * @description 分片总数
             */
            totalChunks: number;
            /** @description 当前分片上传任务id */
            uploadId: string;
        };
        PartitioningFileVo: {
            /** @description 文件名称 */
            fileName?: string;
            /** @description 文件上传minio后地址名 */
            filePathName?: string;
            /** @description 所有分片预上传url */
            map?: {
                [key: string]: string;
            };
            /** @description 文件md5 */
            md5?: string;
            /**
             * Format: int32
             * @description 分片总数
             */
            totalChunks?: number;
            /** @description 当前分片上传任务id */
            uploadId?: string;
        };
        /** @description 响应信息主体 */
        RChunkFileVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            data?: components["schemas"]["ChunkFileVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListSysOssVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["SysOssVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RPartitioningFileVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            data?: components["schemas"]["PartitioningFileVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RString: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: string;
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RSysOssUploadVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            data?: components["schemas"]["SysOssUploadVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RSysOssVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            data?: components["schemas"]["SysOssVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RVoid: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: Record<string, never>;
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description OSS对象存储分页查询对象 sys_oss */
        SysOssBo: {
            /** @description 创建者 */
            createBy?: string;
            /** @description 创建部门 */
            createDept?: string;
            /**
             * Format: date-time
             * @description 创建时间
             */
            createTime?: string;
            /** @description 文件名 */
            fileName?: string;
            /** @description 文件大小,单位字节 */
            fileSize?: string;
            /** @description 文件后缀名 */
            fileSuffix?: string;
            /** @description 原名 */
            originalName?: string;
            /** @description ossId */
            ossId?: string;
            /** @description 请求参数 */
            params?: {
                [key: string]: Record<string, never>;
            };
            /** @description 服务商 */
            service?: string;
            /** @description 更新者 */
            updateBy?: string;
            /**
             * Format: date-time
             * @description 更新时间
             */
            updateTime?: string;
            /** @description URL地址 */
            url?: string;
        };
        /** @description 上传对象信息 */
        SysOssUploadVo: {
            arrays?: string;
            /** @description 文件名 */
            fileName?: string;
            /** @description 文件大小,单位字节 */
            fileSize?: string;
            /** @description 对象存储主键 */
            ossId?: string;
            /** @description URL地址 */
            url?: string;
        };
        /** @description OSS对象存储视图对象 sys_oss */
        SysOssVo: {
            /** @description 上传人 */
            createBy?: string;
            /** @description 上传人名称 */
            createByName?: string;
            /**
             * Format: date-time
             * @description 创建时间
             */
            createTime?: string;
            /** @description 文件名 */
            fileName?: string;
            /** @description 文件大小,单位字节 */
            fileSize?: string;
            /** @description 文件后缀名 */
            fileSuffix?: string;
            /** @description 原名 */
            originalName?: string;
            /** @description 对象存储主键 */
            ossId?: string;
            /** @description 服务商 */
            service?: string;
            /** @description URL地址 */
            url?: string;
        };
        UpFile: {
            contentType?: string;
            /** @description base64编码后的文件字节数组 */
            fileByte: string;
            /** @description 文件名 带后缀 abc.jpg */
            fileName: string;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    remove: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /**
                 * @description OSS对象ID串
                 * @example
                 */
                ossIds: string[];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RVoid"];
                };
            };
        };
    };
    download: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /**
                 * @description OSS对象ID
                 * @example
                 */
                ossId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getOssByurl: {
        parameters: {
            query: {
                /** @example  */
                url: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RString"];
                };
            };
        };
    };
    list_1: {
        parameters: {
            query: {
                /**
                 * @example {
                 *       "createBy": "<integer>",
                 *       "createDept": "<string>",
                 *       "createTime": "<string>",
                 *       "fileName": "<string>",
                 *       "fileSize": "<string>",
                 *       "fileSuffix": "<string>",
                 *       "originalName": "<string>",
                 *       "ossId": "<integer>",
                 *       "params": {},
                 *       "service": "<string>",
                 *       "updateBy": "<integer>",
                 *       "updateTime": "<string>",
                 *       "url": "<string>"
                 *     }
                 */
                bo: components["schemas"]["SysOssBo"];
                /**
                 * @example {
                 *       "isAsc": "<string>",
                 *       "orderByColumn": "<string>",
                 *       "pageNum": "<integer>",
                 *       "pageSize": "<integer>"
                 *     }
                 */
                pageQuery: components["schemas"]["PageQuery"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["PageDataVoSysOssVo"];
                };
            };
        };
    };
    listByIds: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /**
                 * @description OSS对象ID串
                 * @example
                 */
                ossIds: string[];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListSysOssVo"];
                };
            };
        };
    };
    checkRepeat: {
        parameters: {
            query: {
                /**
                 * @description 文件分片hash值
                 * @example
                 */
                md5: string;
                /** @example  */
                uploadId?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RChunkFileVo"];
                };
            };
        };
    };
    merge: {
        parameters: {
            query: {
                /**
                 * @description 文件分片hash值
                 * @example
                 */
                md5: string;
                /**
                 * @description 业务页面标识
                 * @example
                 */
                pageCode: string;
                /**
                 * @description 当前分片上传任务id
                 * @example
                 */
                uploadId: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RSysOssVo"];
                };
            };
        };
    };
    uploadFile: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PartitioningFileBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPartitioningFileVo"];
                };
            };
        };
    };
    queryListByIds: {
        parameters: {
            query: {
                /**
                 * @description OSS对象ID串
                 * @example
                 */
                ossIds: string[];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListSysOssVo"];
                };
            };
        };
    };
    upload: {
        parameters: {
            query?: {
                /** @example  */
                originalFilename?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: {
            content: {
                /**
                 * @example {
                 *       "file": ""
                 *     }
                 */
                "multipart/form-data": {
                    /**
                     * Format: binary
                     * @description 文件
                     * @example
                     */
                    file: string;
                };
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RSysOssUploadVo"];
                };
            };
        };
    };
    upload_1: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UpFile"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RSysOssUploadVo"];
                };
            };
        };
    };
    uploadByPath: {
        parameters: {
            query: {
                /**
                 * @description 存储路径
                 * @example
                 */
                path: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: {
            content: {
                /**
                 * @example {
                 *       "file": ""
                 *     }
                 */
                "multipart/form-data": {
                    /**
                     * Format: binary
                     * @description 文件
                     * @example
                     */
                    file: string;
                };
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RSysOssUploadVo"];
                };
            };
        };
    };
}
