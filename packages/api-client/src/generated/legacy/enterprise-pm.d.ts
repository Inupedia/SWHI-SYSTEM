/* eslint-disable */
/**
 * Auto-generated from contracts/openapi/legacy/enterprise-pm.json by @swhi/api-client.
 * Do not edit manually. Run "pnpm api:types:generate" to regenerate.
 */
export interface paths {
    "/api/v1/ext/pm/collectTask/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询列表
         * @description 查询列表
         */
        post: operations["list_10"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/collectTask/packages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** packages_1 */
        post: operations["packages_1"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/collectTask/v1/add": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用新增数据
         * @description 通用新增数据
         */
        post: operations["add_10"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/collectTask/v1/delete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用根据ID删除数据
         * @description 通用根据ID删除数据
         */
        post: operations["delete_10"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/collectTask/v1/details": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用根据ID查询详情
         * @description 通用根据ID查询详情
         */
        post: operations["details_10"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/collectTask/v1/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导出数据
         * @description 通用导出数据
         */
        post: operations["export_10"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/collectTask/v1/importData": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导入数据
         * @description 通用导入数据
         */
        post: operations["importData_10"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/collectTask/v1/importDataSave": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 导入数据保存（基于预览数据集合，而非文件上传）
         * @description 导入数据保存（基于预览数据集合，而非文件上传）
         */
        post: operations["importDataSave_10"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/collectTask/v1/importPreview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作
         * @description 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作
         */
        post: operations["importPreview_10"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/collectTask/v1/importTemplate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导出导入模板
         * @description 通用导出导入模板
         */
        post: operations["importTemplate_10"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/collectTask/v1/page": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用分页查询接口
         * @description 通用分页查询接口
         */
        post: operations["page_10"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/collectTask/v1/pdf/download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 通用数据转pdf文件
         * @description 通用数据转pdf文件
         */
        get: operations["downloadPdf_10"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/collectTask/v1/update": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用修改数据
         * @description 通用修改数据
         */
        post: operations["update_10"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/collectTask/v1/word/download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 通用数据转word文件
         * @description 通用数据转word文件
         */
        get: operations["downloadWord_10"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/collectTask/v1/workflow/agree": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 同意工作流接口
         * @description 同意工作流接口
         */
        post: operations["agreeWorkFlow_10"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/collectTask/v1/workflow/refuse": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 拒绝工作流接口
         * @description 拒绝工作流接口
         */
        post: operations["refuseWorkFlow_10"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/collectTask/v1/workflow/start": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 发起工作流接口
         * @description 发起工作流接口
         */
        post: operations["startWorkFlow_10"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/deliverable/archive": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** archive */
        post: operations["archive"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/deliverable/archiveAction": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 按指定版本执行归档操作并生成归档记录
         * @description 按指定版本执行归档操作并生成归档记录
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmDeliverableBatchBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RListPmDeliverableBatchVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/deliverable/batchDetails": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询交付/归档批次明细（供标准表单带入明细、数量及锁定版本）
         * @description 查询交付/归档批次明细（供标准表单带入明细、数量及锁定版本）
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmDeliverableBatchBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RListPmDeliverableBatchVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/deliverable/deliver": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 按指定版本执行交付操作并生成交付批次
         * @description 按指定版本执行交付操作并生成交付批次
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmDeliverableBatchBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RListPmDeliverableBatchVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/deliverable/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询列表
         * @description 查询列表
         */
        post: operations["list_9"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/deliverable/pending": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 分页查询待处理成果列表
         * @description 分页查询待处理成果列表
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PageQueryBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["PageDataVoPmDeliverableVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/deliverable/print": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** print */
        post: operations["print"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/deliverable/v1/add": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用新增数据
         * @description 通用新增数据
         */
        post: operations["add_9"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/deliverable/v1/delete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用根据ID删除数据
         * @description 通用根据ID删除数据
         */
        post: operations["delete_9"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/deliverable/v1/details": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用根据ID查询详情
         * @description 通用根据ID查询详情
         */
        post: operations["details_9"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/deliverable/v1/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导出数据
         * @description 通用导出数据
         */
        post: operations["export_9"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/deliverable/v1/importData": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导入数据
         * @description 通用导入数据
         */
        post: operations["importData_9"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/deliverable/v1/importDataSave": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 导入数据保存（基于预览数据集合，而非文件上传）
         * @description 导入数据保存（基于预览数据集合，而非文件上传）
         */
        post: operations["importDataSave_9"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/deliverable/v1/importPreview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作
         * @description 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作
         */
        post: operations["importPreview_9"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/deliverable/v1/importTemplate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导出导入模板
         * @description 通用导出导入模板
         */
        post: operations["importTemplate_9"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/deliverable/v1/page": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用分页查询接口
         * @description 通用分页查询接口
         */
        post: operations["page_9"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/deliverable/v1/pdf/download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 通用数据转pdf文件
         * @description 通用数据转pdf文件
         */
        get: operations["downloadPdf_9"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/deliverable/v1/update": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用修改数据
         * @description 通用修改数据
         */
        post: operations["update_9"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/deliverable/v1/word/download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 通用数据转word文件
         * @description 通用数据转word文件
         */
        get: operations["downloadWord_9"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/deliverable/v1/workflow/agree": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 同意工作流接口
         * @description 同意工作流接口
         */
        post: operations["agreeWorkFlow_9"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/deliverable/v1/workflow/refuse": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 拒绝工作流接口
         * @description 拒绝工作流接口
         */
        post: operations["refuseWorkFlow_9"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/deliverable/v1/workflow/start": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 发起工作流接口
         * @description 发起工作流接口
         */
        post: operations["startWorkFlow_9"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/deliverable/version": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** version_1 */
        post: operations["version_1"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/deliverable/versions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** versions */
        post: operations["versions"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/documentOverview/page": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 资料总览只读聚合查询
         * @description 资料总览只读聚合查询
         *     统一引用来源材料、跨专业交接、踏勘记录及成果交付物原记录，不复制文件副本
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PageQueryBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["PageDataVoPmDocumentOverviewVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/engineering/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询列表
         * @description 查询列表
         */
        post: operations["list_8"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/engineering/v1/add": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 建立工程
         * @description 建立工程
         *     自动生成 GC 编码，支持工程类型（含多类型组合）、等别、规模、建设性质及坐标
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmEngineeringBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmEngineeringVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/engineering/v1/delete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 删除工程（本期不支持）
         * @description 删除工程（本期不支持）
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["QueryBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RVoid"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/engineering/v1/details": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查看工程详情
         * @description 查看工程详情
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["QueryBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmEngineeringVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/engineering/v1/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导出数据
         * @description 通用导出数据
         */
        post: operations["export_8"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/engineering/v1/importData": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导入数据
         * @description 通用导入数据
         */
        post: operations["importData_8"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/engineering/v1/importDataSave": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 导入数据保存（基于预览数据集合，而非文件上传）
         * @description 导入数据保存（基于预览数据集合，而非文件上传）
         */
        post: operations["importDataSave_8"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/engineering/v1/importPreview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作
         * @description 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作
         */
        post: operations["importPreview_8"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/engineering/v1/importTemplate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导出导入模板
         * @description 通用导出导入模板
         */
        post: operations["importTemplate_8"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/engineering/v1/page": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 分页查询工程列表
         * @description 分页查询工程列表
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PageQueryBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["PageDataVoPmEngineeringVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/engineering/v1/pdf/download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 通用数据转pdf文件
         * @description 通用数据转pdf文件
         */
        get: operations["downloadPdf_8"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/engineering/v1/update": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 修改工程
         * @description 修改工程
         *     工程编码不可修改
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmEngineeringBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmEngineeringVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/engineering/v1/word/download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 通用数据转word文件
         * @description 通用数据转word文件
         */
        get: operations["downloadWord_8"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/engineering/v1/workflow/agree": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 同意工作流接口
         * @description 同意工作流接口
         */
        post: operations["agreeWorkFlow_8"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/engineering/v1/workflow/refuse": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 拒绝工作流接口
         * @description 拒绝工作流接口
         */
        post: operations["refuseWorkFlow_8"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/engineering/v1/workflow/start": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 发起工作流接口
         * @description 发起工作流接口
         */
        post: operations["startWorkFlow_8"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/exchange/collect/packages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查看本专业负责的收资工作包
         * @description 查看本专业负责的收资工作包
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmExchangeProvideBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RListPmPlanNodeVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/exchange/collect/page": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 分页查询本专业接收的收资交接列表（与提资侧共享同一记录）
         * @description 分页查询本专业接收的收资交接列表（与提资侧共享同一记录）
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PageQueryBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["PageDataVoPmExchangeHandoverVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/exchange/collect/sign": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 收资侧按具体版本号签收或退回
         * @description 收资侧按具体版本号签收或退回
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmExchangeSignBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmExchangeHandoverVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/exchange/details": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查看跨专业交接详情（含全部版本与签收退回历史）
         * @description 查看跨专业交接详情（含全部版本与签收退回历史）
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmExchangeProvideBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmExchangeHandoverVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/exchange/provide/packages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查看本专业负责的提资工作包
         * @description 查看本专业负责的提资工作包
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmExchangeProvideBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RListPmPlanNodeVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/exchange/provide/page": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 分页查询本专业提供的提资交接列表
         * @description 分页查询本专业提供的提资交接列表
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PageQueryBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["PageDataVoPmExchangeHandoverVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/exchange/provide/saveDraft": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 保存提资草稿
         * @description 保存提资草稿
         *     草稿允许先填写信息，暂不校验附件
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmExchangeProvideBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmExchangeHandoverVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/exchange/provide/send": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 正式发送提资或修订发送新版本
         * @description 正式发送提资或修订发送新版本
         *     发送前强制校验附件非空，版本号自增
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmExchangeProvideBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmExchangeHandoverVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/hello/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 探活并回显当前登录用户
         * @description 无 Query、无 Body。成功示例：{"code":200,"msg":"操作成功","data":"hello qc"}
         */
        get: operations["index"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/map/basemap/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询底图服务配置列表（授权参数已掩码脱敏）
         * @description 查询底图服务配置列表（授权参数已掩码脱敏）
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RListPmBasemapConfigVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/map/basemap/resetDefault": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 恢复默认底图设置
         * @description 恢复默认底图设置
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RListPmBasemapConfigVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/map/basemap/save": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 保存底图服务配置（天地图等授权参数支持脱敏回显）
         * @description 保存底图服务配置（天地图等授权参数支持脱敏回显）
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmBasemapConfigBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmBasemapConfigVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/map/basemap/test": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 检测底图服务连通性
         * @description 检测底图服务连通性
         *     如实返回可用、授权参数无效、服务不可达或未配置，不伪造连通成功
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmBasemapConfigBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmBasemapConfigVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/map/project/detail": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询单项目地图详情（含建设阶段与踏勘点位）
         * @description 查询单项目地图详情（含建设阶段与踏勘点位）
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmMapProjectQueryBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmMapProjectDetailVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/map/projects": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询全局一张图项目点位清单及数量统计
         * @description 查询全局一张图项目点位清单及数量统计
         *     区分筛选总数、已定位数与待定位数；无坐标项目保留在清单且经纬度为空
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmMapProjectQueryBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmMapOverviewVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/meeting/add": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 新增会议事项
         * @description 新增会议事项
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmMeetingBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmMeetingVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/meeting/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 取消会议事项
         * @description 取消会议事项
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmMeetingBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmMeetingVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/meeting/details": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查看会议详情
         * @description 查看会议详情
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["QueryBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmMeetingVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/meeting/page": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 分页查询会议列表
         * @description 分页查询会议列表
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PageQueryBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["PageDataVoPmMeetingVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/meeting/update": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 编辑会议事项
         * @description 编辑会议事项
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmMeetingBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmMeetingVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/planNode/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询列表
         * @description 查询列表
         */
        post: operations["list_7"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/planNode/package": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** savePackage */
        post: operations["savePackage"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/planNode/task": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** saveTask */
        post: operations["saveTask"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/planNode/task/assignees": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** assignees */
        post: operations["assignees"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/planNode/task/gantt": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询项目分阶段甘特视图
         * @description 查询项目分阶段甘特视图
         *     保留工作包/任务层级，展开设计/校核/审查环节，未配置时提示待配置
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmPlanNodeBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RListPmTaskGanttRowVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/planNode/task/handle": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** handle */
        post: operations["handle"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/planNode/task/stagePlans/save": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 保存设计/校核/审查分阶段甘特计划
         * @description 保存设计/校核/审查分阶段甘特计划
         *     受任务与工作包范围约束，允许有依据的并行重叠
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmTaskStagePlanBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RListPmTaskStagePlanVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/planNode/tree": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** tree */
        post: operations["tree"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/planNode/v1/add": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用新增数据
         * @description 通用新增数据
         */
        post: operations["add_7"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/planNode/v1/delete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用根据ID删除数据
         * @description 通用根据ID删除数据
         */
        post: operations["delete_7"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/planNode/v1/details": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用根据ID查询详情
         * @description 通用根据ID查询详情
         */
        post: operations["details_7"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/planNode/v1/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导出数据
         * @description 通用导出数据
         */
        post: operations["export_7"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/planNode/v1/importData": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导入数据
         * @description 通用导入数据
         */
        post: operations["importData_7"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/planNode/v1/importDataSave": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 导入数据保存（基于预览数据集合，而非文件上传）
         * @description 导入数据保存（基于预览数据集合，而非文件上传）
         */
        post: operations["importDataSave_7"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/planNode/v1/importPreview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作
         * @description 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作
         */
        post: operations["importPreview_7"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/planNode/v1/importTemplate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导出导入模板
         * @description 通用导出导入模板
         */
        post: operations["importTemplate_7"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/planNode/v1/page": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用分页查询接口
         * @description 通用分页查询接口
         */
        post: operations["page_7"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/planNode/v1/pdf/download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 通用数据转pdf文件
         * @description 通用数据转pdf文件
         */
        get: operations["downloadPdf_7"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/planNode/v1/update": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用修改数据
         * @description 通用修改数据
         */
        post: operations["update_7"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/planNode/v1/word/download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 通用数据转word文件
         * @description 通用数据转word文件
         */
        get: operations["downloadWord_7"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/planNode/v1/workflow/agree": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 同意工作流接口
         * @description 同意工作流接口
         */
        post: operations["agreeWorkFlow_7"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/planNode/v1/workflow/refuse": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 拒绝工作流接口
         * @description 拒绝工作流接口
         */
        post: operations["refuseWorkFlow_7"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/planNode/v1/workflow/start": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 发起工作流接口
         * @description 发起工作流接口
         */
        post: operations["startWorkFlow_7"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/project/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询列表
         * @description 查询列表
         */
        post: operations["list_6"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/project/v1/add": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 在工程下建立项目
         * @description 在工程下建立项目
         *     自动生成 XM 编码，返回完整项目详情及所属工程信息
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmProjectBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmProjectVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/project/v1/allPage": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 分页查询全部项目
         * @description 分页查询全部项目
         *     不要求传 engineeringId，可按关键字筛选项目名称/编码、合同号、工程名称/编码
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PageQueryBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["PageDataVoPmProjectVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/project/v1/delete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 删除项目（本期不支持）
         * @description 删除项目（本期不支持）
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["QueryBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RVoid"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/project/v1/details": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查看项目详情
         * @description 查看项目详情
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["QueryBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmProjectVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/project/v1/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导出数据
         * @description 通用导出数据
         */
        post: operations["export_6"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/project/v1/importData": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导入数据
         * @description 通用导入数据
         */
        post: operations["importData_6"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/project/v1/importDataSave": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 导入数据保存（基于预览数据集合，而非文件上传）
         * @description 导入数据保存（基于预览数据集合，而非文件上传）
         */
        post: operations["importDataSave_6"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/project/v1/importPreview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作
         * @description 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作
         */
        post: operations["importPreview_6"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/project/v1/importTemplate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导出导入模板
         * @description 通用导出导入模板
         */
        post: operations["importTemplate_6"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/project/v1/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 分页查询全部项目
         * @description 分页查询全部项目
         *     不要求传 engineeringId，可按关键字筛选项目名称/编码、合同号、工程名称/编码
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PageQueryBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["PageDataVoPmProjectVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/project/v1/page": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 分页查询某工程下的项目列表
         * @description 分页查询某工程下的项目列表
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PageQueryBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["PageDataVoPmProjectVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/project/v1/pdf/download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 通用数据转pdf文件
         * @description 通用数据转pdf文件
         */
        get: operations["downloadPdf_6"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/project/v1/update": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 修改项目
         * @description 修改项目
         *     项目编码与所属工程不可修改
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmProjectBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmProjectVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/project/v1/word/download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 通用数据转word文件
         * @description 通用数据转word文件
         */
        get: operations["downloadWord_6"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/project/v1/workflow/agree": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 同意工作流接口
         * @description 同意工作流接口
         */
        post: operations["agreeWorkFlow_6"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/project/v1/workflow/refuse": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 拒绝工作流接口
         * @description 拒绝工作流接口
         */
        post: operations["refuseWorkFlow_6"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/project/v1/workflow/start": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 发起工作流接口
         * @description 发起工作流接口
         */
        post: operations["startWorkFlow_6"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/projectRoleCandidate/delete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 移除岗位候选人
         * @description 移除岗位候选人
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmProjectRoleCandidateBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RVoid"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/projectRoleCandidate/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询项目岗位候选人列表
         * @description 查询项目岗位候选人列表
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmProjectRoleCandidateBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RListPmProjectRoleCandidateVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/projectRoleCandidate/save": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 配置本专业设计/校核/审查岗位候选人
         * @description 配置本专业设计/校核/审查岗位候选人
         *     岗位与人员必填，岗位职责选填，支持同岗位多人
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmProjectRoleCandidateBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmProjectRoleCandidateVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/projectSpecialty/current": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** current */
        post: operations["current"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/projectSpecialty/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查看专业负责人历史任命与交接记录
         * @description 查看专业负责人历史任命与交接记录
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmProjectSpecialtySaveBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RListPmProjectSpecialtyVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/projectSpecialty/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询列表
         * @description 查询列表
         */
        post: operations["list_5"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/projectSpecialty/save": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** save_1 */
        post: operations["save_1"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/projectSpecialty/v1/add": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用新增数据
         * @description 通用新增数据
         */
        post: operations["add_5"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/projectSpecialty/v1/delete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用根据ID删除数据
         * @description 通用根据ID删除数据
         */
        post: operations["delete_5"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/projectSpecialty/v1/details": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用根据ID查询详情
         * @description 通用根据ID查询详情
         */
        post: operations["details_5"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/projectSpecialty/v1/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导出数据
         * @description 通用导出数据
         */
        post: operations["export_5"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/projectSpecialty/v1/importData": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导入数据
         * @description 通用导入数据
         */
        post: operations["importData_5"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/projectSpecialty/v1/importDataSave": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 导入数据保存（基于预览数据集合，而非文件上传）
         * @description 导入数据保存（基于预览数据集合，而非文件上传）
         */
        post: operations["importDataSave_5"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/projectSpecialty/v1/importPreview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作
         * @description 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作
         */
        post: operations["importPreview_5"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/projectSpecialty/v1/importTemplate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导出导入模板
         * @description 通用导出导入模板
         */
        post: operations["importTemplate_5"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/projectSpecialty/v1/page": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用分页查询接口
         * @description 通用分页查询接口
         */
        post: operations["page_5"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/projectSpecialty/v1/pdf/download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 通用数据转pdf文件
         * @description 通用数据转pdf文件
         */
        get: operations["downloadPdf_5"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/projectSpecialty/v1/update": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用修改数据
         * @description 通用修改数据
         */
        post: operations["update_5"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/projectSpecialty/v1/word/download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 通用数据转word文件
         * @description 通用数据转word文件
         */
        get: operations["downloadWord_5"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/projectSpecialty/v1/workflow/agree": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 同意工作流接口
         * @description 同意工作流接口
         */
        post: operations["agreeWorkFlow_5"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/projectSpecialty/v1/workflow/refuse": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 拒绝工作流接口
         * @description 拒绝工作流接口
         */
        post: operations["refuseWorkFlow_5"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/projectSpecialty/v1/workflow/start": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 发起工作流接口
         * @description 发起工作流接口
         */
        post: operations["startWorkFlow_5"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/provideTask/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询列表
         * @description 查询列表
         */
        post: operations["list_4"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/provideTask/packages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** packages */
        post: operations["packages"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/provideTask/v1/add": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用新增数据
         * @description 通用新增数据
         */
        post: operations["add_4"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/provideTask/v1/delete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用根据ID删除数据
         * @description 通用根据ID删除数据
         */
        post: operations["delete_4"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/provideTask/v1/details": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用根据ID查询详情
         * @description 通用根据ID查询详情
         */
        post: operations["details_4"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/provideTask/v1/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导出数据
         * @description 通用导出数据
         */
        post: operations["export_4"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/provideTask/v1/importData": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导入数据
         * @description 通用导入数据
         */
        post: operations["importData_4"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/provideTask/v1/importDataSave": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 导入数据保存（基于预览数据集合，而非文件上传）
         * @description 导入数据保存（基于预览数据集合，而非文件上传）
         */
        post: operations["importDataSave_4"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/provideTask/v1/importPreview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作
         * @description 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作
         */
        post: operations["importPreview_4"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/provideTask/v1/importTemplate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导出导入模板
         * @description 通用导出导入模板
         */
        post: operations["importTemplate_4"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/provideTask/v1/page": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用分页查询接口
         * @description 通用分页查询接口
         */
        post: operations["page_4"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/provideTask/v1/pdf/download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 通用数据转pdf文件
         * @description 通用数据转pdf文件
         */
        get: operations["downloadPdf_4"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/provideTask/v1/update": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用修改数据
         * @description 通用修改数据
         */
        post: operations["update_4"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/provideTask/v1/word/download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 通用数据转word文件
         * @description 通用数据转word文件
         */
        get: operations["downloadWord_4"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/provideTask/v1/workflow/agree": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 同意工作流接口
         * @description 同意工作流接口
         */
        post: operations["agreeWorkFlow_4"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/provideTask/v1/workflow/refuse": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 拒绝工作流接口
         * @description 拒绝工作流接口
         */
        post: operations["refuseWorkFlow_4"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/provideTask/v1/workflow/start": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 发起工作流接口
         * @description 发起工作流接口
         */
        post: operations["startWorkFlow_4"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/sourceFolder/add": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 新增材料目录
         * @description 新增材料目录
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmSourceFolderBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmSourceFolder"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/sourceFolder/delete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 删除空材料目录
         * @description 删除空材料目录
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmSourceFolderBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RVoid"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/sourceFolder/tree": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询项目来源材料树状目录（商务/设计）
         * @description 查询项目来源材料树状目录（商务/设计）
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmSourceFolderBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RListPmSourceFolderVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/sourceFolder/update": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 修改材料目录
         * @description 修改材料目录
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmSourceFolderBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmSourceFolder"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/sourceMaterial/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询列表
         * @description 查询列表
         */
        post: operations["list_3"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/sourceMaterial/register": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** register */
        post: operations["register"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/sourceMaterial/v1/add": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用新增数据
         * @description 通用新增数据
         */
        post: operations["add_3"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/sourceMaterial/v1/delete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用根据ID删除数据
         * @description 通用根据ID删除数据
         */
        post: operations["delete_3"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/sourceMaterial/v1/details": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用根据ID查询详情
         * @description 通用根据ID查询详情
         */
        post: operations["details_3"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/sourceMaterial/v1/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导出数据
         * @description 通用导出数据
         */
        post: operations["export_3"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/sourceMaterial/v1/importData": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导入数据
         * @description 通用导入数据
         */
        post: operations["importData_3"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/sourceMaterial/v1/importDataSave": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 导入数据保存（基于预览数据集合，而非文件上传）
         * @description 导入数据保存（基于预览数据集合，而非文件上传）
         */
        post: operations["importDataSave_3"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/sourceMaterial/v1/importPreview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作
         * @description 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作
         */
        post: operations["importPreview_3"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/sourceMaterial/v1/importTemplate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导出导入模板
         * @description 通用导出导入模板
         */
        post: operations["importTemplate_3"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/sourceMaterial/v1/page": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用分页查询接口
         * @description 通用分页查询接口
         */
        post: operations["page_3"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/sourceMaterial/v1/pdf/download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 通用数据转pdf文件
         * @description 通用数据转pdf文件
         */
        get: operations["downloadPdf_3"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/sourceMaterial/v1/update": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用修改数据
         * @description 通用修改数据
         */
        post: operations["update_3"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/sourceMaterial/v1/word/download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 通用数据转word文件
         * @description 通用数据转word文件
         */
        get: operations["downloadWord_3"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/sourceMaterial/v1/workflow/agree": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 同意工作流接口
         * @description 同意工作流接口
         */
        post: operations["agreeWorkFlow_3"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/sourceMaterial/v1/workflow/refuse": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 拒绝工作流接口
         * @description 拒绝工作流接口
         */
        post: operations["refuseWorkFlow_3"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/sourceMaterial/v1/workflow/start": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 发起工作流接口
         * @description 发起工作流接口
         */
        post: operations["startWorkFlow_3"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/sourceMaterial/version": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** version */
        post: operations["version"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/specialty/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** list_11 */
        get: operations["list_11"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyAssignee/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询列表
         * @description 查询列表
         */
        post: operations["list_2"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyAssignee/notify": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** notifyAgain */
        post: operations["notifyAgain"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyAssignee/notifyLogs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查看踏勘工作包的两次通知记录
         * @description 查看踏勘工作包的两次通知记录
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmSurveyAssigneeBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RListPmSurveyNotifyLogVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyAssignee/save": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** save */
        post: operations["save"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyAssignee/v1/add": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用新增数据
         * @description 通用新增数据
         */
        post: operations["add_2"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyAssignee/v1/delete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用根据ID删除数据
         * @description 通用根据ID删除数据
         */
        post: operations["delete_2"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyAssignee/v1/details": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用根据ID查询详情
         * @description 通用根据ID查询详情
         */
        post: operations["details_2"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyAssignee/v1/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导出数据
         * @description 通用导出数据
         */
        post: operations["export_2"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyAssignee/v1/importData": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导入数据
         * @description 通用导入数据
         */
        post: operations["importData_2"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyAssignee/v1/importDataSave": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 导入数据保存（基于预览数据集合，而非文件上传）
         * @description 导入数据保存（基于预览数据集合，而非文件上传）
         */
        post: operations["importDataSave_2"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyAssignee/v1/importPreview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作
         * @description 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作
         */
        post: operations["importPreview_2"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyAssignee/v1/importTemplate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导出导入模板
         * @description 通用导出导入模板
         */
        post: operations["importTemplate_2"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyAssignee/v1/page": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用分页查询接口
         * @description 通用分页查询接口
         */
        post: operations["page_2"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyAssignee/v1/pdf/download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 通用数据转pdf文件
         * @description 通用数据转pdf文件
         */
        get: operations["downloadPdf_2"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyAssignee/v1/update": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用修改数据
         * @description 通用修改数据
         */
        post: operations["update_2"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyAssignee/v1/word/download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 通用数据转word文件
         * @description 通用数据转word文件
         */
        get: operations["downloadWord_2"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyAssignee/v1/workflow/agree": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 同意工作流接口
         * @description 同意工作流接口
         */
        post: operations["agreeWorkFlow_2"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyAssignee/v1/workflow/refuse": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 拒绝工作流接口
         * @description 拒绝工作流接口
         */
        post: operations["refuseWorkFlow_2"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyAssignee/v1/workflow/start": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 发起工作流接口
         * @description 发起工作流接口
         */
        post: operations["startWorkFlow_2"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyRecord/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询列表
         * @description 查询列表
         */
        post: operations["list_1"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyRecord/v1/add": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用新增数据
         * @description 通用新增数据
         */
        post: operations["add_1"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyRecord/v1/delete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用根据ID删除数据
         * @description 通用根据ID删除数据
         */
        post: operations["delete_1"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyRecord/v1/details": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用根据ID查询详情
         * @description 通用根据ID查询详情
         */
        post: operations["details_1"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyRecord/v1/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导出数据
         * @description 通用导出数据
         */
        post: operations["export_1"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyRecord/v1/importData": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导入数据
         * @description 通用导入数据
         */
        post: operations["importData_1"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyRecord/v1/importDataSave": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 导入数据保存（基于预览数据集合，而非文件上传）
         * @description 导入数据保存（基于预览数据集合，而非文件上传）
         */
        post: operations["importDataSave_1"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyRecord/v1/importPreview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作
         * @description 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作
         */
        post: operations["importPreview_1"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyRecord/v1/importTemplate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导出导入模板
         * @description 通用导出导入模板
         */
        post: operations["importTemplate_1"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyRecord/v1/page": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用分页查询接口
         * @description 通用分页查询接口
         */
        post: operations["page_1"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyRecord/v1/pdf/download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 通用数据转pdf文件
         * @description 通用数据转pdf文件
         */
        get: operations["downloadPdf_1"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyRecord/v1/update": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用修改数据
         * @description 通用修改数据
         */
        post: operations["update_1"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyRecord/v1/word/download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 通用数据转word文件
         * @description 通用数据转word文件
         */
        get: operations["downloadWord_1"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyRecord/v1/workflow/agree": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 同意工作流接口
         * @description 同意工作流接口
         */
        post: operations["agreeWorkFlow_1"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyRecord/v1/workflow/refuse": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 拒绝工作流接口
         * @description 拒绝工作流接口
         */
        post: operations["refuseWorkFlow_1"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/surveyRecord/v1/workflow/start": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 发起工作流接口
         * @description 发起工作流接口
         */
        post: operations["startWorkFlow_1"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/taskReview/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询列表
         * @description 查询列表
         */
        post: operations["list"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/taskReview/reply": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** reply */
        post: operations["reply"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/taskReview/v1/add": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用新增数据
         * @description 通用新增数据
         */
        post: operations["add"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/taskReview/v1/delete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用根据ID删除数据
         * @description 通用根据ID删除数据
         */
        post: operations["delete"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/taskReview/v1/details": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用根据ID查询详情
         * @description 通用根据ID查询详情
         */
        post: operations["details"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/taskReview/v1/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导出数据
         * @description 通用导出数据
         */
        post: operations["export"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/taskReview/v1/importData": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导入数据
         * @description 通用导入数据
         */
        post: operations["importData"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/taskReview/v1/importDataSave": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 导入数据保存（基于预览数据集合，而非文件上传）
         * @description 导入数据保存（基于预览数据集合，而非文件上传）
         */
        post: operations["importDataSave"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/taskReview/v1/importPreview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作
         * @description 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作
         */
        post: operations["importPreview"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/taskReview/v1/importTemplate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用导出导入模板
         * @description 通用导出导入模板
         */
        post: operations["importTemplate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/taskReview/v1/page": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用分页查询接口
         * @description 通用分页查询接口
         */
        post: operations["page"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/taskReview/v1/pdf/download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 通用数据转pdf文件
         * @description 通用数据转pdf文件
         */
        get: operations["downloadPdf"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/taskReview/v1/update": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 通用修改数据
         * @description 通用修改数据
         */
        post: operations["update"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/taskReview/v1/word/download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 通用数据转word文件
         * @description 通用数据转word文件
         */
        get: operations["downloadWord"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/taskReview/v1/workflow/agree": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 同意工作流接口
         * @description 同意工作流接口
         */
        post: operations["agreeWorkFlow"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/taskReview/v1/workflow/refuse": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 拒绝工作流接口
         * @description 拒绝工作流接口
         */
        post: operations["refuseWorkFlow"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/taskReview/v1/workflow/start": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 发起工作流接口
         * @description 发起工作流接口
         */
        post: operations["startWorkFlow"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/timeAdjustment/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 受影响人员确认已采纳的时间调整
         * @description 受影响人员确认已采纳的时间调整
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmTimeAdjustmentHandleBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmTimeAdjustmentVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/timeAdjustment/handle": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 处理时间调整建议（采纳、退回、转计划变更、生效）
         * @description 处理时间调整建议（采纳、退回、转计划变更、生效）
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmTimeAdjustmentHandleBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmTimeAdjustmentVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/timeAdjustment/page": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 分页查询时间调整建议记录
         * @description 分页查询时间调整建议记录
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PageQueryBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["PageDataVoPmTimeAdjustmentVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/timeAdjustment/submit": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 提出时间调整建议
         * @description 提出时间调整建议
         *     保留原批准日期与建议日期，不直接覆盖当前计划
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmTimeAdjustmentBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmTimeAdjustmentVo"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/v1/config/{configName}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 获取配置文件内容
         * @description 获取配置文件内容
         */
        get: operations["getConfig"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/pm/workbench/calendar": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询工作台日历事项
         * @description 查询工作台日历事项
         *     聚合设计校审、踏勘与会议事项，支持时间区间、项目及类型/状态/优先级独立筛选
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmCalendarQueryBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RListPmCalendarItemVo"];
                    };
                };
            };
        };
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
        /** @description 单个查询条件DTO */
        ConditionBo: {
            /** @description 字段名 */
            field?: string;
            /** @description 操作符（eq/like/between等） */
            operator?: string;
            /** @description 字段值 */
            value?: Record<string, never>;
        };
        /** @description 同意对象 */
        HandlerWorkFlowBoPmCollectTaskBo: {
            bo: components["schemas"]["PmCollectTaskBo"];
            comments?: string;
            formData?: {
                empty?: boolean;
            } & {
                [key: string]: Record<string, never>;
            };
            processInstanceId?: string;
            signInfo?: string;
        };
        /** @description 同意对象 */
        HandlerWorkFlowBoPmDeliverableBo: {
            bo: components["schemas"]["PmDeliverableBo"];
            comments?: string;
            formData?: {
                empty?: boolean;
            } & {
                [key: string]: Record<string, never>;
            };
            processInstanceId?: string;
            signInfo?: string;
        };
        /** @description 同意对象 */
        HandlerWorkFlowBoPmEngineeringBo: {
            bo: components["schemas"]["PmEngineeringBo"];
            comments?: string;
            formData?: {
                empty?: boolean;
            } & {
                [key: string]: Record<string, never>;
            };
            processInstanceId?: string;
            signInfo?: string;
        };
        /** @description 同意对象 */
        HandlerWorkFlowBoPmPlanNodeBo: {
            bo: components["schemas"]["PmPlanNodeBo"];
            comments?: string;
            formData?: {
                empty?: boolean;
            } & {
                [key: string]: Record<string, never>;
            };
            processInstanceId?: string;
            signInfo?: string;
        };
        /** @description 同意对象 */
        HandlerWorkFlowBoPmProjectBo: {
            bo: components["schemas"]["PmProjectBo"];
            comments?: string;
            formData?: {
                empty?: boolean;
            } & {
                [key: string]: Record<string, never>;
            };
            processInstanceId?: string;
            signInfo?: string;
        };
        /** @description 同意对象 */
        HandlerWorkFlowBoPmProjectSpecialtyBo: {
            bo: components["schemas"]["PmProjectSpecialtyBo"];
            comments?: string;
            formData?: {
                empty?: boolean;
            } & {
                [key: string]: Record<string, never>;
            };
            processInstanceId?: string;
            signInfo?: string;
        };
        /** @description 同意对象 */
        HandlerWorkFlowBoPmProvideTaskBo: {
            bo: components["schemas"]["PmProvideTaskBo"];
            comments?: string;
            formData?: {
                empty?: boolean;
            } & {
                [key: string]: Record<string, never>;
            };
            processInstanceId?: string;
            signInfo?: string;
        };
        /** @description 同意对象 */
        HandlerWorkFlowBoPmSourceMaterialBo: {
            bo: components["schemas"]["PmSourceMaterialBo"];
            comments?: string;
            formData?: {
                empty?: boolean;
            } & {
                [key: string]: Record<string, never>;
            };
            processInstanceId?: string;
            signInfo?: string;
        };
        /** @description 同意对象 */
        HandlerWorkFlowBoPmSurveyAssigneeBo: {
            bo: components["schemas"]["PmSurveyAssigneeBo"];
            comments?: string;
            formData?: {
                empty?: boolean;
            } & {
                [key: string]: Record<string, never>;
            };
            processInstanceId?: string;
            signInfo?: string;
        };
        /** @description 同意对象 */
        HandlerWorkFlowBoPmSurveyRecordBo: {
            bo: components["schemas"]["PmSurveyRecordBo"];
            comments?: string;
            formData?: {
                empty?: boolean;
            } & {
                [key: string]: Record<string, never>;
            };
            processInstanceId?: string;
            signInfo?: string;
        };
        /** @description 同意对象 */
        HandlerWorkFlowBoPmTaskReviewBo: {
            bo: components["schemas"]["PmTaskReviewBo"];
            comments?: string;
            formData?: {
                empty?: boolean;
            } & {
                [key: string]: Record<string, never>;
            };
            processInstanceId?: string;
            signInfo?: string;
        };
        /** @description 导入数据保存请求体（基于预览数据集合，而非文件上传） */
        ImportDataByListBoPmCollectTaskImportVo: {
            /** @description 标段ID */
            bidId?: string;
            /** @description 导入数据集合（通常来自导入预览接口返回的数据） */
            dataList: components["schemas"]["PmCollectTaskImportVo"][];
            /** @description 模块标识,全局唯一,用于获取不同模块导入日志 */
            modelId?: string;
            /** @description 额外参数 */
            paramMap?: {
                [key: string]: Record<string, never>;
            };
            /** @description 项目id */
            projectId?: string;
        };
        /** @description 导入数据保存请求体（基于预览数据集合，而非文件上传） */
        ImportDataByListBoPmDeliverableImportVo: {
            /** @description 标段ID */
            bidId?: string;
            /** @description 导入数据集合（通常来自导入预览接口返回的数据） */
            dataList: components["schemas"]["PmDeliverableImportVo"][];
            /** @description 模块标识,全局唯一,用于获取不同模块导入日志 */
            modelId?: string;
            /** @description 额外参数 */
            paramMap?: {
                [key: string]: Record<string, never>;
            };
            /** @description 项目id */
            projectId?: string;
        };
        /** @description 导入数据保存请求体（基于预览数据集合，而非文件上传） */
        ImportDataByListBoPmEngineeringImportVo: {
            /** @description 标段ID */
            bidId?: string;
            /** @description 导入数据集合（通常来自导入预览接口返回的数据） */
            dataList: components["schemas"]["PmEngineeringImportVo"][];
            /** @description 模块标识,全局唯一,用于获取不同模块导入日志 */
            modelId?: string;
            /** @description 额外参数 */
            paramMap?: {
                [key: string]: Record<string, never>;
            };
            /** @description 项目id */
            projectId?: string;
        };
        /** @description 导入数据保存请求体（基于预览数据集合，而非文件上传） */
        ImportDataByListBoPmPlanNodeImportVo: {
            /** @description 标段ID */
            bidId?: string;
            /** @description 导入数据集合（通常来自导入预览接口返回的数据） */
            dataList: components["schemas"]["PmPlanNodeImportVo"][];
            /** @description 模块标识,全局唯一,用于获取不同模块导入日志 */
            modelId?: string;
            /** @description 额外参数 */
            paramMap?: {
                [key: string]: Record<string, never>;
            };
            /** @description 项目id */
            projectId?: string;
        };
        /** @description 导入数据保存请求体（基于预览数据集合，而非文件上传） */
        ImportDataByListBoPmProjectImportVo: {
            /** @description 标段ID */
            bidId?: string;
            /** @description 导入数据集合（通常来自导入预览接口返回的数据） */
            dataList: components["schemas"]["PmProjectImportVo"][];
            /** @description 模块标识,全局唯一,用于获取不同模块导入日志 */
            modelId?: string;
            /** @description 额外参数 */
            paramMap?: {
                [key: string]: Record<string, never>;
            };
            /** @description 项目id */
            projectId?: string;
        };
        /** @description 导入数据保存请求体（基于预览数据集合，而非文件上传） */
        ImportDataByListBoPmProjectSpecialtyImportVo: {
            /** @description 标段ID */
            bidId?: string;
            /** @description 导入数据集合（通常来自导入预览接口返回的数据） */
            dataList: components["schemas"]["PmProjectSpecialtyImportVo"][];
            /** @description 模块标识,全局唯一,用于获取不同模块导入日志 */
            modelId?: string;
            /** @description 额外参数 */
            paramMap?: {
                [key: string]: Record<string, never>;
            };
            /** @description 项目id */
            projectId?: string;
        };
        /** @description 导入数据保存请求体（基于预览数据集合，而非文件上传） */
        ImportDataByListBoPmProvideTaskImportVo: {
            /** @description 标段ID */
            bidId?: string;
            /** @description 导入数据集合（通常来自导入预览接口返回的数据） */
            dataList: components["schemas"]["PmProvideTaskImportVo"][];
            /** @description 模块标识,全局唯一,用于获取不同模块导入日志 */
            modelId?: string;
            /** @description 额外参数 */
            paramMap?: {
                [key: string]: Record<string, never>;
            };
            /** @description 项目id */
            projectId?: string;
        };
        /** @description 导入数据保存请求体（基于预览数据集合，而非文件上传） */
        ImportDataByListBoPmSourceMaterialImportVo: {
            /** @description 标段ID */
            bidId?: string;
            /** @description 导入数据集合（通常来自导入预览接口返回的数据） */
            dataList: components["schemas"]["PmSourceMaterialImportVo"][];
            /** @description 模块标识,全局唯一,用于获取不同模块导入日志 */
            modelId?: string;
            /** @description 额外参数 */
            paramMap?: {
                [key: string]: Record<string, never>;
            };
            /** @description 项目id */
            projectId?: string;
        };
        /** @description 导入数据保存请求体（基于预览数据集合，而非文件上传） */
        ImportDataByListBoPmSurveyAssigneeImportVo: {
            /** @description 标段ID */
            bidId?: string;
            /** @description 导入数据集合（通常来自导入预览接口返回的数据） */
            dataList: components["schemas"]["PmSurveyAssigneeImportVo"][];
            /** @description 模块标识,全局唯一,用于获取不同模块导入日志 */
            modelId?: string;
            /** @description 额外参数 */
            paramMap?: {
                [key: string]: Record<string, never>;
            };
            /** @description 项目id */
            projectId?: string;
        };
        /** @description 导入数据保存请求体（基于预览数据集合，而非文件上传） */
        ImportDataByListBoPmSurveyRecordImportVo: {
            /** @description 标段ID */
            bidId?: string;
            /** @description 导入数据集合（通常来自导入预览接口返回的数据） */
            dataList: components["schemas"]["PmSurveyRecordImportVo"][];
            /** @description 模块标识,全局唯一,用于获取不同模块导入日志 */
            modelId?: string;
            /** @description 额外参数 */
            paramMap?: {
                [key: string]: Record<string, never>;
            };
            /** @description 项目id */
            projectId?: string;
        };
        /** @description 导入数据保存请求体（基于预览数据集合，而非文件上传） */
        ImportDataByListBoPmTaskReviewImportVo: {
            /** @description 标段ID */
            bidId?: string;
            /** @description 导入数据集合（通常来自导入预览接口返回的数据） */
            dataList: components["schemas"]["PmTaskReviewImportVo"][];
            /** @description 模块标识,全局唯一,用于获取不同模块导入日志 */
            modelId?: string;
            /** @description 额外参数 */
            paramMap?: {
                [key: string]: Record<string, never>;
            };
            /** @description 项目id */
            projectId?: string;
        };
        JsonNode: Record<string, never>;
        key: Record<string, never>;
        MapObject: {
            key?: components["schemas"]["key"];
        };
        /** @description 表格分页数据对象 */
        PageDataVoPmCollectTaskVo: {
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
            rows?: components["schemas"]["PmCollectTaskVo"][];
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
        /** @description 表格分页数据对象 */
        PageDataVoPmDeliverableVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 当前页 */
            current?: number;
            /** @description 消息内容 */
            msg?: string;
            /** @description 列表数据 */
            rows?: components["schemas"]["PmDeliverableVo"][];
            /** @description 每页大小 */
            size?: number;
            /** @description 总记录数 */
            total?: number;
        };
        PageDataVoPmDocumentOverviewVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 当前页 */
            current?: number;
            /** @description 消息内容 */
            msg?: string;
            /** @description 列表数据 */
            rows?: components["schemas"]["PmDocumentOverviewVo"][];
            /** @description 每页大小 */
            size?: number;
            /** @description 总记录数 */
            total?: number;
        };
        /** @description 表格分页数据对象 */
        PageDataVoPmEngineeringVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 当前页 */
            current?: number;
            /** @description 消息内容 */
            msg?: string;
            /** @description 列表数据 */
            rows?: components["schemas"]["PmEngineeringVo"][];
            /** @description 每页大小 */
            size?: number;
            /** @description 总记录数 */
            total?: number;
        };
        PageDataVoPmExchangeHandoverVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 当前页 */
            current?: number;
            /** @description 消息内容 */
            msg?: string;
            /** @description 列表数据 */
            rows?: components["schemas"]["PmExchangeHandoverVo"][];
            /** @description 每页大小 */
            size?: number;
            /** @description 总记录数 */
            total?: number;
        };
        PageDataVoPmMeetingVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 当前页 */
            current?: number;
            /** @description 消息内容 */
            msg?: string;
            /** @description 列表数据 */
            rows?: components["schemas"]["PmMeetingVo"][];
            /** @description 每页大小 */
            size?: number;
            /** @description 总记录数 */
            total?: number;
        };
        /** @description 表格分页数据对象 */
        PageDataVoPmPlanNodeVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 当前页 */
            current?: number;
            /** @description 消息内容 */
            msg?: string;
            /** @description 列表数据 */
            rows?: components["schemas"]["PmPlanNodeVo"][];
            /** @description 每页大小 */
            size?: number;
            /** @description 总记录数 */
            total?: number;
        };
        /** @description 表格分页数据对象 */
        PageDataVoPmProjectSpecialtyVo: {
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
            rows?: components["schemas"]["PmProjectSpecialtyVo"][];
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
        /** @description 表格分页数据对象 */
        PageDataVoPmProjectVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 当前页 */
            current?: number;
            /** @description 消息内容 */
            msg?: string;
            /** @description 列表数据 */
            rows?: components["schemas"]["PmProjectVo"][];
            /** @description 每页大小 */
            size?: number;
            /** @description 总记录数 */
            total?: number;
        };
        /** @description 表格分页数据对象 */
        PageDataVoPmProvideTaskVo: {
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
            rows?: components["schemas"]["PmProvideTaskVo"][];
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
        /** @description 表格分页数据对象 */
        PageDataVoPmSourceMaterialVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 当前页 */
            current?: number;
            /** @description 消息内容 */
            msg?: string;
            /** @description 列表数据 */
            rows?: components["schemas"]["PmSourceMaterialVo"][];
            /** @description 每页大小 */
            size?: number;
            /** @description 总记录数 */
            total?: number;
        };
        /** @description 表格分页数据对象 */
        PageDataVoPmSurveyAssigneeVo: {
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
            rows?: components["schemas"]["PmSurveyAssigneeVo"][];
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
        /** @description 表格分页数据对象 */
        PageDataVoPmSurveyRecordVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 当前页 */
            current?: number;
            /** @description 消息内容 */
            msg?: string;
            /** @description 列表数据 */
            rows?: components["schemas"]["PmSurveyRecordVo"][];
            /** @description 每页大小 */
            size?: number;
            /** @description 总记录数 */
            total?: number;
        };
        /** @description 表格分页数据对象 */
        PageDataVoPmTaskReviewVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 当前页 */
            current?: number;
            /** @description 消息内容 */
            msg?: string;
            /** @description 列表数据 */
            rows?: components["schemas"]["PmTaskReviewVo"][];
            /** @description 每页大小 */
            size?: number;
            /** @description 总记录数 */
            total?: number;
        };
        PageDataVoPmTimeAdjustmentVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 当前页 */
            current?: number;
            /** @description 消息内容 */
            msg?: string;
            /** @description 列表数据 */
            rows?: components["schemas"]["PmTimeAdjustmentVo"][];
            /** @description 每页大小 */
            size?: number;
            /** @description 总记录数 */
            total?: number;
        };
        /** @description 分页请求DTO */
        PageQueryBo: {
            /** @description 通用查询参数 */
            conditions?: components["schemas"]["ConditionBo"][];
            /** @default 1 */
            pageNum: number;
            /** @default 10 */
            pageSize: number;
            /**
             * @description 排序字段，多个字段以英文逗号分隔，如 "createTime" 或 "createTime,updateTime"
             * @default createTime
             */
            sortField: string;
            /**
             * @description 排序方式，多个以英文逗号分隔，与 sortField 一一对应，如 "desc" 或 "desc,asc"；
             *      缺少对应关系时默认 asc
             * @default desc
             */
            sortType: string;
        };
        PmBasemapConfigBo: {
            authToken?: string;
            coordSystem?: string;
            id?: string;
            isDefault?: string;
            layerName?: string;
            remark?: string;
            serviceName?: string;
            serviceType?: string;
            serviceUrl?: string;
        };
        PmBasemapConfigVo: {
            authTokenMasked?: string;
            connectStatus?: string;
            coordSystem?: string;
            hasAuthToken?: boolean;
            id?: string;
            isDefault?: string;
            lastTestTime?: string;
            layerName?: string;
            remark?: string;
            serviceName?: string;
            serviceType?: string;
            serviceUrl?: string;
            updateTime?: string;
        };
        PmCalendarItemVo: {
            constructionStage?: string;
            detailSummary?: string;
            endTime?: string;
            /** @description 处理状态：待办、设计中、校核中、审查中、已安排、已完成、已取消。 */
            handleStatus?: string;
            /** @description 事项类型：设计校审、踏勘、会议、出差、设代。 */
            itemType?: string;
            location?: string;
            pmProjectId?: string;
            /** @description 优先级：普通、紧急。 */
            priority?: string;
            projectName?: string;
            sourceId?: string;
            sourceModule?: string;
            startTime?: string;
            title?: string;
        };
        PmCalendarQueryBo: {
            endDate?: string;
            /** @description 处理状态筛选：待办、设计中、校核中、审查中、已安排、已完成、已取消。 */
            handleStatus?: string;
            /** @description 事项类型筛选：设计校审、踏勘、会议、出差、设代。 */
            itemType?: string;
            pmProjectId?: string;
            /** @description 优先级筛选：普通、紧急。 */
            priority?: string;
            startDate?: string;
        };
        /** @description 收资任务。 */
        PmCollectTask: {
            content?: string;
            /** @description 创建者 */
            createBy?: string;
            /** @description 创建部门 */
            createDept?: string;
            /**
             * Format: date-time
             * @description 创建时间
             */
            createTime?: string;
            delFlag?: string;
            id?: string;
            ossId?: string;
            /** @description 请求参数 */
            params?: {
                [key: string]: Record<string, never>;
            };
            planNodeId?: string;
            /** Format: int32 */
            sortNo?: number;
            specialtyValue?: string;
            taskName?: string;
            /** @description 更新者 */
            updateBy?: string;
            /**
             * Format: date-time
             * @description 更新时间
             */
            updateTime?: string;
        };
        PmCollectTaskBo: {
            businessId?: Record<string, never>;
            content?: string;
            id?: string;
            ossId?: string;
            planNodeId?: string;
            pmProjectId?: string;
            /** Format: int32 */
            sortNo?: number;
            specialtyValue?: string;
            taskName?: string;
        };
        PmCollectTaskImportVo: {
            taskName?: string;
        };
        PmCollectTaskVo: {
            content?: string;
            id?: string;
            ossId?: string;
            planNodeId?: string;
            /** Format: int32 */
            sortNo?: number;
            specialtyValue?: string;
            taskName?: string;
        };
        /** @description 成果。 */
        PmDeliverable: {
            /** @description 创建者 */
            createBy?: string;
            /** @description 创建部门 */
            createDept?: string;
            /**
             * Format: date-time
             * @description 创建时间
             */
            createTime?: string;
            delFlag?: string;
            deliverableName?: string;
            id?: string;
            /** @description 请求参数 */
            params?: {
                [key: string]: Record<string, never>;
            };
            planNodeId?: string;
            specialtyValue?: string;
            /** @description 更新者 */
            updateBy?: string;
            /**
             * Format: date-time
             * @description 更新时间
             */
            updateTime?: string;
        };
        PmDeliverableBatchBo: {
            batchNo?: string;
            pmProjectId?: string;
            remark?: string;
            versionIds?: number[];
        };
        PmDeliverableBatchVo: {
            batchNo?: string;
            batchType?: string;
            deliverableId?: string;
            deliverableName?: string;
            id?: string;
            operateTime?: string;
            operatorUserId?: string;
            operatorUserName?: string;
            ossId?: string;
            pmProjectId?: string;
            remark?: string;
            specialtyValue?: string;
            versionId?: string;
            versionNo?: number;
        };
        PmDeliverableBo: {
            deliverableName?: string;
            id?: string;
            ossId?: string;
            planNodeId?: string;
            pmProjectId?: string;
            specialtyValue?: string;
            versionId?: string;
        };
        PmDeliverableImportVo: {
            deliverableName?: string;
        };
        PmDeliverableVersionVo: {
            deliverableId?: string;
            id?: string;
            ossId?: string;
            uploadTime?: string;
            uploadUserId?: string;
            versionNo?: number;
        };
        PmDeliverableVo: {
            deliverableName?: string;
            deliverStatus?: string;
            id?: string;
            ossId?: string;
            planNodeId?: string;
            specialtyValue?: string;
            versionId?: string;
            versionNo?: number;
        };
        PmDocumentOverviewVo: {
            businessStatus?: string;
            businessUsage?: string;
            constructionStage?: string;
            documentName?: string;
            fileFormat?: string;
            folderCategory?: string;
            ossId?: string;
            pmProjectId?: string;
            projectName?: string;
            sourceId?: string;
            /** @description 业务来源模块：SOURCE_MATERIAL、EXCHANGE、SURVEY_RECORD、DELIVERABLE。 */
            sourceModule?: string;
            specialtyValue?: string;
            updateTime?: string;
            versionNo?: number;
        };
        /** @description 工程入参。 */
        PmEngineeringBo: {
            constructionNature?: string;
            engineeringCode?: string;
            engineeringGrade?: string;
            engineeringName?: string;
            engineeringScale?: string;
            engineeringSubTypes?: string;
            engineeringType?: string;
            id?: string;
            latitude?: number;
            location?: string;
            longitude?: number;
            ossId?: string;
            ownerName?: string;
        };
        /** @description 工程导入。这一批不单独做导入。 */
        PmEngineeringImportVo: {
            engineeringName?: string;
            location?: string;
            ownerName?: string;
        };
        /** @description 工程返回。 */
        PmEngineeringVo: {
            constructionNature?: string;
            createBy?: string;
            createDept?: string;
            createTime?: string;
            engineeringCode?: string;
            engineeringGrade?: string;
            engineeringName?: string;
            engineeringScale?: string;
            engineeringSubTypes?: string;
            engineeringType?: string;
            engineeringTypeName?: string;
            id?: string;
            latitude?: number;
            location?: string;
            longitude?: number;
            ossId?: string;
            ownerName?: string;
            projectCount?: string;
            updateBy?: string;
            updateTime?: string;
        };
        PmExchangeHandoverVo: {
            collectNodeId?: string;
            content?: string;
            createTime?: string;
            currentVersionNo?: number;
            id?: string;
            ossId?: string;
            pmProjectId?: string;
            provideNodeId?: string;
            provideSpecialty?: string;
            receiveSpecialty?: string;
            signLogs?: components["schemas"]["PmExchangeSignLogVo"][];
            status?: string;
            title?: string;
            updateTime?: string;
            versions?: components["schemas"]["PmExchangeVersionVo"][];
        };
        PmExchangeProvideBo: {
            changeNote?: string;
            collectNodeId?: string;
            content?: string;
            fileName?: string;
            fileSize?: string;
            id?: string;
            ossId?: string;
            pmProjectId?: string;
            provideNodeId?: string;
            provideSpecialty?: string;
            receiveSpecialty?: string;
            title?: string;
        };
        PmExchangeSignBo: {
            /** @description 动作：签收、退回。 */
            action?: string;
            handoverId?: string;
            opinion?: string;
            versionNo?: number;
        };
        PmExchangeSignLogVo: {
            action?: string;
            handoverId?: string;
            id?: string;
            operateTime?: string;
            operatorUserId?: string;
            operatorUserName?: string;
            opinion?: string;
            versionNo?: number;
        };
        PmExchangeVersionVo: {
            changeNote?: string;
            fileName?: string;
            fileSize?: string;
            handoverId?: string;
            id?: string;
            ossId?: string;
            sendTime?: string;
            sendUserId?: string;
            sendUserName?: string;
            versionNo?: number;
        };
        PmMapOverviewVo: {
            locatedCount?: number;
            projects?: components["schemas"]["PmMapProjectItemVo"][];
            totalCount?: number;
            unlocatedCount?: number;
        };
        PmMapProjectDetailVo: {
            project?: components["schemas"]["PmMapProjectItemVo"];
            surveyPoints?: components["schemas"]["PmSurveyRecordVo"][];
        };
        PmMapProjectItemVo: {
            constructionNature?: string;
            constructionStage?: string;
            engineeringCode?: string;
            engineeringGrade?: string;
            engineeringId?: string;
            engineeringName?: string;
            engineeringScale?: string;
            engineeringType?: string;
            engineeringTypeName?: string;
            latitude?: number;
            located?: boolean;
            location?: string;
            locationHint?: string;
            longitude?: number;
            ownerName?: string;
            projectCode?: string;
            projectId?: string;
            projectName?: string;
        };
        PmMapProjectQueryBo: {
            constructionStage?: string;
            engineeringType?: string;
            keyword?: string;
            projectId?: string;
        };
        PmMeetingBo: {
            constructionStage?: string;
            endTime?: string;
            id?: string;
            location?: string;
            meetingName?: string;
            meetingType?: string;
            organizerUserId?: string;
            ossId?: string;
            participantUserIds?: string;
            pmProjectId?: string;
            priority?: string;
            remark?: string;
            startTime?: string;
        };
        PmMeetingVo: {
            constructionStage?: string;
            createTime?: string;
            endTime?: string;
            id?: string;
            location?: string;
            meetingName?: string;
            meetingStatus?: string;
            meetingType?: string;
            organizerUserId?: string;
            organizerUserName?: string;
            ossId?: string;
            participantUserIds?: string;
            pmProjectId?: string;
            priority?: string;
            projectName?: string;
            remark?: string;
            startTime?: string;
            updateTime?: string;
        };
        /** @description 策划树上的分组、工作包或子任务。 */
        PmPlanNode: {
            /** @description 创建者 */
            createBy?: string;
            /** @description 创建部门 */
            createDept?: string;
            /** @description 创建时间 */
            createTime?: string;
            delFlag?: string;
            handleStatus?: string;
            historyProcessInstanceId?: string;
            id?: string;
            leadUserIds?: string;
            level?: number;
            nodeName?: string;
            nodePath?: string;
            nodeType?: string;
            /** @description 节点用途：TIME_CONTROL 时间控制节点，SUMMARY 普通汇总节点，MILESTONE 里程碑。 */
            nodeUsage?: string;
            ossId?: string;
            /** @description 请求参数 */
            params?: components["schemas"]["MapObject"];
            parentId?: string;
            plannedEndDate?: string;
            plannedStartDate?: string;
            pmProjectId?: string;
            processDefinitionId?: string;
            processInstanceId?: string;
            remark?: string;
            resultRequirement?: string;
            sortNo?: number;
            sortPath?: string;
            specialtyValues?: string;
            taskType?: string;
            /** @description 更新者 */
            updateBy?: string;
            /** @description 更新时间 */
            updateTime?: string;
            verifyStatus?: string;
            workContent?: string;
        };
        /** @description 分组入参。 */
        PmPlanNodeBo: {
            id?: string;
            nodeName?: string;
            /** @description 节点用途：TIME_CONTROL 时间控制节点、SUMMARY 普通汇总节点（默认）、MILESTONE 里程碑。 */
            nodeUsage?: string;
            ossId?: string;
            parentId?: string;
            plannedEndDate?: string;
            plannedStartDate?: string;
            pmProjectId?: string;
            remark?: string;
            sortNo?: number;
            workContent?: string;
        };
        /** @description 策划导入。这一批不单独做导入。 */
        PmPlanNodeImportVo: {
            nodeName?: string;
        };
        /** @description 工作包入参。负责人由保存时从团队抄下。 */
        PmPlanNodePackageBo: {
            id?: string;
            nodeName?: string;
            ossId?: string;
            parentId?: string;
            plannedEndDate?: string;
            plannedStartDate?: string;
            pmProjectId?: string;
            remark?: string;
            resultRequirement?: string;
            sortNo?: number;
            specialtyValues?: string;
            taskType?: string;
            workContent?: string;
        };
        /** @description 设计子任务入参。 */
        PmPlanNodeTaskBo: {
            id?: string;
            nodeName?: string;
            ossId?: string;
            parentId?: string;
            plannedEndDate?: string;
            plannedStartDate?: string;
            pmProjectId?: string;
            remark?: string;
            resultRequirement?: string;
            sortNo?: number;
        };
        /** @description 策划节点。层级和两条路径由保存时写入。 */
        PmPlanNodeVo: {
            createTime?: string;
            handleStatus?: string;
            id?: string;
            leadUserIds?: string;
            level?: number;
            nodeName?: string;
            nodePath?: string;
            nodeType?: string;
            nodeUsage?: string;
            ossId?: string;
            parentId?: string;
            plannedEndDate?: string;
            plannedStartDate?: string;
            pmProjectId?: string;
            remark?: string;
            resultRequirement?: string;
            sortNo?: number;
            sortPath?: string;
            specialtyValues?: string;
            taskType?: string;
            updateTime?: string;
            workContent?: string;
        };
        /** @description 项目入参。 */
        PmProjectBo: {
            chiefUserId?: string;
            constructionNature?: string;
            /** @description 建设阶段别名（V1.2 统一口径，传此字段时与 designStage 等价）。 */
            constructionStage?: string;
            contractAmount?: number;
            contractNo?: string;
            /** @description 建设阶段（兼容原 designStage 字段）。 */
            designStage?: string;
            engineeringGrade?: string;
            engineeringId?: string;
            engineeringScale?: string;
            engineeringSubTypes?: string;
            engineeringType?: string;
            id?: string;
            latitude?: number;
            longitude?: number;
            ossId?: string;
            plannedEndDate?: string;
            plannedStartDate?: string;
            projectCode?: string;
            projectName?: string;
        };
        /** @description 项目导入。这一批不单独做导入。 */
        PmProjectImportVo: {
            designStage?: string;
            projectName?: string;
        };
        PmProjectRoleCandidateBo: {
            /** @description 岗位职责，选填，允许为空。 */
            dutyDesc?: string;
            id?: string;
            pmProjectId?: string;
            qualificationNo?: string;
            roleType?: string;
            specialtyValue?: string;
            userId?: string;
            validUntil?: string;
        };
        PmProjectRoleCandidateVo: {
            createTime?: string;
            dutyDesc?: string;
            id?: string;
            pmProjectId?: string;
            qualificationNo?: string;
            roleType?: string;
            specialtyLabel?: string;
            specialtyValue?: string;
            userId?: string;
            userName?: string;
            validUntil?: string;
        };
        /** @description 项目选用的专业和负责人。离任记录保留。 */
        PmProjectSpecialty: {
            /** @description 创建者 */
            createBy?: string;
            /** @description 创建部门 */
            createDept?: string;
            /**
             * Format: date-time
             * @description 创建时间
             */
            createTime?: string;
            delFlag?: string;
            historyProcessInstanceId?: string;
            id?: string;
            inUse?: string;
            leadUserId?: string;
            ossId?: string;
            /** @description 请求参数 */
            params?: {
                [key: string]: Record<string, never>;
            };
            pmProjectId?: string;
            processDefinitionId?: string;
            processInstanceId?: string;
            specialtyValue?: string;
            /** @description 更新者 */
            updateBy?: string;
            /**
             * Format: date-time
             * @description 更新时间
             */
            updateTime?: string;
            verifyStatus?: string;
        };
        /** @description 团队行入参。整份名单走保存接口。 */
        PmProjectSpecialtyBo: {
            businessId?: Record<string, never>;
            id?: string;
            inUse?: string;
            leadUserId?: string;
            ossId?: string;
            pmProjectId?: string;
            specialtyValue?: string;
        };
        /** @description 团队导入。这一批不单独做导入。 */
        PmProjectSpecialtyImportVo: {
            specialtyValue?: string;
        };
        /** @description 一个专业和它的负责人。 */
        PmProjectSpecialtyItem: {
            leadUserId?: string;
            specialtyValue?: string;
        };
        /** @description 一次提交项目当前要启用的专业和负责人。 */
        PmProjectSpecialtySaveBo: {
            items?: components["schemas"]["PmProjectSpecialtyItem"][];
            pmProjectId?: string;
        };
        /** @description 当前在用的一个专业。 */
        PmProjectSpecialtyVo: {
            createTime?: string;
            id?: string;
            inUse?: string;
            leadUserId?: string;
            leadUserName?: string;
            pmProjectId?: string;
            specialtyLabel?: string;
            specialtyValue?: string;
            updateTime?: string;
        };
        /** @description 项目团队。设总在专业名单之外。 */
        PmProjectTeamVo: {
            chiefUserId?: string;
            chiefUserName?: string;
            pmProjectId?: string;
            specialties?: components["schemas"]["PmProjectSpecialtyVo"][];
        };
        /** @description 项目返回。合同金额用字符串。 */
        PmProjectVo: {
            chiefUserId?: string;
            chiefUserName?: string;
            constructionNature?: string;
            constructionStage?: string;
            contractAmount?: string;
            contractNo?: string;
            createBy?: string;
            createDept?: string;
            createTime?: string;
            designStage?: string;
            engineeringCode?: string;
            engineeringGrade?: string;
            engineeringId?: string;
            engineeringName?: string;
            engineeringScale?: string;
            engineeringSubTypes?: string;
            engineeringType?: string;
            engineeringTypeName?: string;
            id?: string;
            latitude?: number;
            location?: string;
            longitude?: number;
            ossId?: string;
            ownerName?: string;
            plannedEndDate?: string;
            plannedStartDate?: string;
            projectCode?: string;
            projectName?: string;
            updateBy?: string;
            updateTime?: string;
        };
        /** @description 提资任务。 */
        PmProvideTask: {
            content?: string;
            /** @description 创建者 */
            createBy?: string;
            /** @description 创建部门 */
            createDept?: string;
            /**
             * Format: date-time
             * @description 创建时间
             */
            createTime?: string;
            delFlag?: string;
            id?: string;
            ossId?: string;
            /** @description 请求参数 */
            params?: {
                [key: string]: Record<string, never>;
            };
            planNodeId?: string;
            /** Format: int32 */
            sortNo?: number;
            specialtyValue?: string;
            taskName?: string;
            /** @description 更新者 */
            updateBy?: string;
            /**
             * Format: date-time
             * @description 更新时间
             */
            updateTime?: string;
        };
        PmProvideTaskBo: {
            businessId?: Record<string, never>;
            content?: string;
            id?: string;
            ossId?: string;
            planNodeId?: string;
            pmProjectId?: string;
            /** Format: int32 */
            sortNo?: number;
            specialtyValue?: string;
            taskName?: string;
        };
        PmProvideTaskImportVo: {
            taskName?: string;
        };
        PmProvideTaskVo: {
            content?: string;
            id?: string;
            ossId?: string;
            planNodeId?: string;
            /** Format: int32 */
            sortNo?: number;
            specialtyValue?: string;
            taskName?: string;
        };
        /** @description 登记材料时的一个文件。 */
        PmSourceFileItem: {
            fileName?: string;
            ossId?: string;
        };
        /** @description 给已有文件换一版。 */
        PmSourceFileVersionBo: {
            changeNote?: string;
            fileId?: string;
            ossId?: string;
        };
        /** @description 文件的一个版本。 */
        PmSourceFileVersionVo: {
            changeNote?: string;
            fileId?: string;
            id?: string;
            ossId?: string;
            uploadTime?: string;
            uploadUserId?: string;
            versionNo?: number;
        };
        /** @description 材料下的一个文件和它的全部版本。 */
        PmSourceFileVo: {
            fileName?: string;
            id?: string;
            materialId?: string;
            versions?: components["schemas"]["PmSourceFileVersionVo"][];
        };
        PmSourceFolder: {
            /** @description 创建者 */
            createBy?: string;
            /** @description 创建部门 */
            createDept?: string;
            /** @description 创建时间 */
            createTime?: string;
            delFlag?: string;
            folderCategory?: string;
            folderName?: string;
            id?: string;
            /** @description 请求参数 */
            params?: components["schemas"]["MapObject"];
            parentId?: string;
            pmProjectId?: string;
            sortNo?: number;
            /** @description 更新者 */
            updateBy?: string;
            /** @description 更新时间 */
            updateTime?: string;
        };
        PmSourceFolderBo: {
            folderCategory?: string;
            folderName?: string;
            id?: string;
            parentId?: string;
            pmProjectId?: string;
            sortNo?: number;
        };
        PmSourceFolderVo: {
            children?: components["schemas"]["PmSourceFolderVo"][];
            folderCategory?: string;
            folderName?: string;
            id?: string;
            materialCount?: string;
            parentId?: string;
            pmProjectId?: string;
            sortNo?: number;
        };
        /** @description 来源材料。 */
        PmSourceMaterial: {
            /** @description 创建者 */
            createBy?: string;
            /** @description 创建部门 */
            createDept?: string;
            /**
             * Format: date-time
             * @description 创建时间
             */
            createTime?: string;
            delFlag?: string;
            historyProcessInstanceId?: string;
            id?: string;
            materialCode?: string;
            materialName?: string;
            materialType?: string;
            ossId?: string;
            ownerUserId?: string;
            /** @description 请求参数 */
            params?: {
                [key: string]: Record<string, never>;
            };
            pmProjectId?: string;
            processDefinitionId?: string;
            processInstanceId?: string;
            /** Format: date */
            receiveDate?: string;
            remark?: string;
            sourceDocNo?: string;
            sourceOrg?: string;
            /** @description 更新者 */
            updateBy?: string;
            /**
             * Format: date-time
             * @description 更新时间
             */
            updateTime?: string;
            verifyStatus?: string;
        };
        /** @description 来源材料入参。登记和换版走单独的方法。 */
        PmSourceMaterialBo: {
            businessId?: Record<string, never>;
            id?: string;
            materialCode?: string;
            materialName?: string;
            materialType?: string;
            ossId?: string;
            ownerUserId?: string;
            pmProjectId?: string;
            /** Format: date */
            receiveDate?: string;
            remark?: string;
            sourceDocNo?: string;
            sourceOrg?: string;
        };
        /** @description 来源材料导入。这一批不单独做导入。 */
        PmSourceMaterialImportVo: {
            materialName?: string;
        };
        /** @description 登记来源材料。 */
        PmSourceMaterialRegisterBo: {
            businessUsage?: string;
            fileFormat?: string;
            files?: components["schemas"]["PmSourceFileItem"][];
            folderCategory?: string;
            folderId?: string;
            materialCode?: string;
            materialName?: string;
            materialType?: string;
            ownerUserId?: string;
            pmProjectId?: string;
            receiveDate?: string;
            remark?: string;
            sourceDocNo?: string;
            sourceOrg?: string;
        };
        /** @description 来源材料返回。 */
        PmSourceMaterialVo: {
            businessUsage?: string;
            createBy?: string;
            createDept?: string;
            createTime?: string;
            fileCount?: number;
            fileFormat?: string;
            files?: components["schemas"]["PmSourceFileVo"][];
            folderCategory?: string;
            folderId?: string;
            folderName?: string;
            id?: string;
            materialCode?: string;
            materialName?: string;
            materialType?: string;
            ossId?: string;
            ownerUserId?: string;
            ownerUserName?: string;
            pmProjectId?: string;
            receiveDate?: string;
            remark?: string;
            sourceDocNo?: string;
            sourceOrg?: string;
            updateBy?: string;
            updateTime?: string;
        };
        /** @description 系统字典中的一个专业。 */
        PmSpecialtyVo: {
            dictLabel?: string;
            dictSort?: number;
            dictValue?: string;
        };
        /** @description 踏勘人员。 */
        PmSurveyAssignee: {
            /** @description 创建者 */
            createBy?: string;
            /** @description 创建部门 */
            createDept?: string;
            /**
             * Format: date-time
             * @description 创建时间
             */
            createTime?: string;
            delFlag?: string;
            id?: string;
            /** @description 请求参数 */
            params?: {
                [key: string]: Record<string, never>;
            };
            planNodeId?: string;
            specialtyValue?: string;
            /** @description 更新者 */
            updateBy?: string;
            /**
             * Format: date-time
             * @description 更新时间
             */
            updateTime?: string;
            userId?: string;
        };
        /** @description 选择踏勘人员。 */
        PmSurveyAssigneeBo: {
            planNodeId?: string;
            specialtyValue?: string;
            userIds?: number[];
        };
        PmSurveyAssigneeImportVo: {
            userId?: string;
        };
        PmSurveyAssigneeVo: {
            id?: string;
            planNodeId?: string;
            specialtyValue?: string;
            userId?: string;
        };
        PmSurveyNotifyLogVo: {
            id?: string;
            message?: string;
            notifyRound?: number;
            notifyTime?: string;
            planNodeId?: string;
            receiverUserIds?: string;
            specialtyValue?: string;
            triggerUserId?: string;
            triggerUserName?: string;
        };
        /** @description 踏勘记录。附件写在 ossId。 */
        PmSurveyRecord: {
            content?: string;
            /** @description 创建者 */
            createBy?: string;
            /** @description 创建部门 */
            createDept?: string;
            /** @description 创建时间 */
            createTime?: string;
            delFlag?: string;
            id?: string;
            latitude?: number;
            location?: string;
            longitude?: number;
            ossId?: string;
            /** @description 请求参数 */
            params?: components["schemas"]["MapObject"];
            planNodeId?: string;
            specialtyValue?: string;
            surveyTime?: string;
            /** @description 更新者 */
            updateBy?: string;
            /** @description 更新时间 */
            updateTime?: string;
            userId?: string;
        };
        /** @description 踏勘记录入参。 */
        PmSurveyRecordBo: {
            content?: string;
            latitude?: number;
            location?: string;
            longitude?: number;
            ossId?: string;
            planNodeId?: string;
            specialtyValue?: string;
            surveyTime?: string;
        };
        PmSurveyRecordImportVo: {
            location?: string;
        };
        PmSurveyRecordVo: {
            content?: string;
            id?: string;
            latitude?: number;
            location?: string;
            longitude?: number;
            ossId?: string;
            planNodeId?: string;
            specialtyValue?: string;
            surveyTime?: string;
            userId?: string;
        };
        /** @description 指定设计人、校核人、审查人。 */
        PmTaskAssigneeBo: {
            checkUserId?: string;
            designUserId?: string;
            reviewUserId?: string;
            taskNodeId?: string;
        };
        PmTaskGanttRowVo: {
            delayed?: boolean;
            handleStatus?: string;
            id?: string;
            level?: number;
            nodeName?: string;
            nodeType?: string;
            nodeUsage?: string;
            parentId?: string;
            plannedEndDate?: string;
            plannedStartDate?: string;
            returned?: boolean;
            sortPath?: string;
            stageConfigured?: boolean;
            stages?: components["schemas"]["PmTaskStagePlanVo"][];
            taskType?: string;
        };
        /** @description 设计办理。submit 提交，return 退回。 */
        PmTaskHandleBo: {
            action?: string;
            opinion?: string;
            reviewStage?: string;
            taskNodeId?: string;
        };
        /** @description 办理之后的状态。退回时带上校审记录。 */
        PmTaskHandleVo: {
            handleStatus?: string;
            reviewId?: string;
            taskNodeId?: string;
        };
        /** @description 在同一条校审记录上填写整改回复。 */
        PmTaskReplyBo: {
            id?: string;
            reply?: string;
        };
        /** @description 一轮校审意见和整改回复。 */
        PmTaskReview: {
            /** @description 创建者 */
            createBy?: string;
            /** @description 创建部门 */
            createDept?: string;
            /**
             * Format: date-time
             * @description 创建时间
             */
            createTime?: string;
            delFlag?: string;
            id?: string;
            opinion?: string;
            /** @description 请求参数 */
            params?: {
                [key: string]: Record<string, never>;
            };
            reply?: string;
            reviewStage?: string;
            taskNodeId?: string;
            /** @description 更新者 */
            updateBy?: string;
            /**
             * Format: date-time
             * @description 更新时间
             */
            updateTime?: string;
        };
        /** @description 校审记录入参。回复走单独方法。 */
        PmTaskReviewBo: {
            businessId?: Record<string, never>;
            id?: string;
            reply?: string;
            taskNodeId?: string;
        };
        /** @description 校审导入。这一批不单独做导入。 */
        PmTaskReviewImportVo: {
            opinion?: string;
        };
        /** @description 一轮校审意见和整改回复。 */
        PmTaskReviewVo: {
            id?: string;
            opinion?: string;
            reply?: string;
            reviewStage?: string;
            taskNodeId?: string;
        };
        PmTaskStagePlanBo: {
            stages?: components["schemas"]["StageItem"][];
            taskNodeId?: string;
        };
        PmTaskStagePlanVo: {
            actualEndDate?: string;
            actualStartDate?: string;
            assigneeUserId?: string;
            assigneeUserName?: string;
            id?: string;
            parallelReason?: string;
            plannedEndDate?: string;
            plannedStartDate?: string;
            stageStatus?: string;
            stageType?: string;
            taskNodeId?: string;
        };
        PmTimeAdjustmentBo: {
            impactDesc?: string;
            planNodeId?: string;
            proposedEndDate?: string;
            proposedStartDate?: string;
            reason?: string;
        };
        PmTimeAdjustmentHandleBo: {
            /** @description 动作：采纳、退回、转计划变更、生效。 */
            action?: string;
            handleRemark?: string;
            id?: string;
        };
        PmTimeAdjustmentVo: {
            affectedConfirmed?: string;
            createTime?: string;
            handleRemark?: string;
            handlerUserId?: string;
            handlerUserName?: string;
            id?: string;
            impactDesc?: string;
            nodeName?: string;
            nodeType?: string;
            oldEndDate?: string;
            oldStartDate?: string;
            planNodeId?: string;
            pmProjectId?: string;
            proposedEndDate?: string;
            proposedStartDate?: string;
            proposerUserId?: string;
            proposerUserName?: string;
            reason?: string;
            status?: string;
            updateTime?: string;
        };
        /** @description 通用查询条件DTO */
        QueryBo: {
            /** @description 通用查询参数 */
            conditions?: components["schemas"]["ConditionBo"][];
        };
        /** @description 响应信息主体 */
        RJsonNode: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            data?: components["schemas"]["JsonNode"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListLong: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: number[];
            /** @description 消息内容 */
            msg?: string;
        };
        RListPmBasemapConfigVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmBasemapConfigVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        RListPmCalendarItemVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmCalendarItemVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListPmCollectTaskImportVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmCollectTaskImportVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListPmCollectTaskVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmCollectTaskVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        RListPmDeliverableBatchVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmDeliverableBatchVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListPmDeliverableImportVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmDeliverableImportVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListPmDeliverableVersionVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmDeliverableVersionVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListPmDeliverableVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmDeliverableVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListPmEngineeringImportVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmEngineeringImportVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListPmEngineeringVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmEngineeringVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListPmPlanNodeImportVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmPlanNodeImportVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListPmPlanNodeVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmPlanNodeVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListPmProjectImportVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmProjectImportVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        RListPmProjectRoleCandidateVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmProjectRoleCandidateVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListPmProjectSpecialtyImportVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmProjectSpecialtyImportVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListPmProjectSpecialtyVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmProjectSpecialtyVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListPmProjectVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmProjectVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListPmProvideTaskImportVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmProvideTaskImportVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListPmProvideTaskVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmProvideTaskVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        RListPmSourceFolderVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmSourceFolderVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListPmSourceMaterialImportVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmSourceMaterialImportVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListPmSourceMaterialVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmSourceMaterialVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListPmSpecialtyVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmSpecialtyVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListPmSurveyAssigneeImportVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmSurveyAssigneeImportVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListPmSurveyAssigneeVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmSurveyAssigneeVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        RListPmSurveyNotifyLogVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmSurveyNotifyLogVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListPmSurveyRecordImportVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmSurveyRecordImportVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListPmSurveyRecordVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmSurveyRecordVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        RListPmTaskGanttRowVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmTaskGanttRowVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListPmTaskReviewImportVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmTaskReviewImportVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListPmTaskReviewVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmTaskReviewVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        RListPmTaskStagePlanVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmTaskStagePlanVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        RPmBasemapConfigVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmBasemapConfigVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RPmCollectTask: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            data?: components["schemas"]["PmCollectTask"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RPmCollectTaskVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            data?: components["schemas"]["PmCollectTaskVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RPmDeliverable: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            data?: components["schemas"]["PmDeliverable"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RPmDeliverableVersionVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmDeliverableVersionVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RPmDeliverableVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmDeliverableVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RPmEngineeringVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmEngineeringVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        RPmExchangeHandoverVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmExchangeHandoverVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        RPmMapOverviewVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmMapOverviewVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        RPmMapProjectDetailVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmMapProjectDetailVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        RPmMeetingVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmMeetingVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RPmPlanNode: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmPlanNode"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RPmPlanNodeVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmPlanNodeVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        RPmProjectRoleCandidateVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmProjectRoleCandidateVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RPmProjectSpecialty: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            data?: components["schemas"]["PmProjectSpecialty"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RPmProjectSpecialtyVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            data?: components["schemas"]["PmProjectSpecialtyVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RPmProjectTeamVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmProjectTeamVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RPmProjectVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmProjectVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RPmProvideTask: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            data?: components["schemas"]["PmProvideTask"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RPmProvideTaskVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            data?: components["schemas"]["PmProvideTaskVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RPmSourceFileVersionVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmSourceFileVersionVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        RPmSourceFolder: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmSourceFolder"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RPmSourceMaterial: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            data?: components["schemas"]["PmSourceMaterial"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RPmSourceMaterialVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmSourceMaterialVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RPmSurveyAssignee: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            data?: components["schemas"]["PmSurveyAssignee"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RPmSurveyAssigneeVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            data?: components["schemas"]["PmSurveyAssigneeVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RPmSurveyRecord: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmSurveyRecord"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RPmSurveyRecordVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            data?: components["schemas"]["PmSurveyRecordVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RPmTaskHandleVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmTaskHandleVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RPmTaskReview: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            data?: components["schemas"]["PmTaskReview"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RPmTaskReviewVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmTaskReviewVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        RPmTimeAdjustmentVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmTimeAdjustmentVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RStartProcessInstanceVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            data?: components["schemas"]["StartProcessInstanceVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RString: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: string;
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RVoid: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: null;
            /** @description 消息内容 */
            msg?: string;
        };
        StageItem: {
            assigneeUserId?: string;
            /** @description 与前一环节存在时间重叠并行时的依据说明，可空。 */
            parallelReason?: string;
            plannedEndDate?: string;
            plannedStartDate?: string;
            stageType?: string;
        };
        /** @description 开始流程实例返回体 */
        StartProcessInstanceVo: {
            /** @description 流程模板实例 ID */
            processDefinitionId?: string;
            /** @description 流程实例唯一 ID */
            processInstanceId?: string;
            /** @description 流程模板名称 */
            templateName?: string;
        };
        /** @description 发起流程传输体 */
        StartWorkflowBoPmCollectTaskBo: {
            /** @description 标段ID */
            bidId?: string;
            bo: components["schemas"]["PmCollectTaskBo"];
            /** @description 流程表单数据 */
            formData: {
                empty?: boolean;
            } & {
                [key: string]: Record<string, never>;
            };
            /** @description 流程自选审核人 Map<节点标识, 审核人列表> */
            processUsers?: {
                [key: string]: components["schemas"]["UserInfoBo"][];
            };
            /** @description 所属项目ID */
            projectId?: string;
            /** @description 后端处理类 */
            serviceClass?: string;
            /** @description 模板ID */
            templateId?: string;
        };
        /** @description 发起流程传输体 */
        StartWorkflowBoPmDeliverableBo: {
            /** @description 标段ID */
            bidId?: string;
            bo: components["schemas"]["PmDeliverableBo"];
            /** @description 流程表单数据 */
            formData: {
                empty?: boolean;
            } & {
                [key: string]: Record<string, never>;
            };
            /** @description 流程自选审核人 Map<节点标识, 审核人列表> */
            processUsers?: {
                [key: string]: components["schemas"]["UserInfoBo"][];
            };
            /** @description 所属项目ID */
            projectId?: string;
            /** @description 后端处理类 */
            serviceClass?: string;
            /** @description 模板ID */
            templateId?: string;
        };
        /** @description 发起流程传输体 */
        StartWorkflowBoPmEngineeringBo: {
            /** @description 标段ID */
            bidId?: string;
            bo: components["schemas"]["PmEngineeringBo"];
            /** @description 流程表单数据 */
            formData: {
                empty?: boolean;
            } & {
                [key: string]: Record<string, never>;
            };
            /** @description 流程自选审核人 Map<节点标识, 审核人列表> */
            processUsers?: {
                [key: string]: components["schemas"]["UserInfoBo"][];
            };
            /** @description 所属项目ID */
            projectId?: string;
            /** @description 后端处理类 */
            serviceClass?: string;
            /** @description 模板ID */
            templateId?: string;
        };
        /** @description 发起流程传输体 */
        StartWorkflowBoPmPlanNodeBo: {
            /** @description 标段ID */
            bidId?: string;
            bo: components["schemas"]["PmPlanNodeBo"];
            /** @description 流程表单数据 */
            formData: {
                empty?: boolean;
            } & {
                [key: string]: Record<string, never>;
            };
            /** @description 流程自选审核人 Map<节点标识, 审核人列表> */
            processUsers?: {
                [key: string]: components["schemas"]["UserInfoBo"][];
            };
            /** @description 所属项目ID */
            projectId?: string;
            /** @description 后端处理类 */
            serviceClass?: string;
            /** @description 模板ID */
            templateId?: string;
        };
        /** @description 发起流程传输体 */
        StartWorkflowBoPmProjectBo: {
            /** @description 标段ID */
            bidId?: string;
            bo: components["schemas"]["PmProjectBo"];
            /** @description 流程表单数据 */
            formData: {
                empty?: boolean;
            } & {
                [key: string]: Record<string, never>;
            };
            /** @description 流程自选审核人 Map<节点标识, 审核人列表> */
            processUsers?: {
                [key: string]: components["schemas"]["UserInfoBo"][];
            };
            /** @description 所属项目ID */
            projectId?: string;
            /** @description 后端处理类 */
            serviceClass?: string;
            /** @description 模板ID */
            templateId?: string;
        };
        /** @description 发起流程传输体 */
        StartWorkflowBoPmProjectSpecialtyBo: {
            /** @description 标段ID */
            bidId?: string;
            bo: components["schemas"]["PmProjectSpecialtyBo"];
            /** @description 流程表单数据 */
            formData: {
                empty?: boolean;
            } & {
                [key: string]: Record<string, never>;
            };
            /** @description 流程自选审核人 Map<节点标识, 审核人列表> */
            processUsers?: {
                [key: string]: components["schemas"]["UserInfoBo"][];
            };
            /** @description 所属项目ID */
            projectId?: string;
            /** @description 后端处理类 */
            serviceClass?: string;
            /** @description 模板ID */
            templateId?: string;
        };
        /** @description 发起流程传输体 */
        StartWorkflowBoPmProvideTaskBo: {
            /** @description 标段ID */
            bidId?: string;
            bo: components["schemas"]["PmProvideTaskBo"];
            /** @description 流程表单数据 */
            formData: {
                empty?: boolean;
            } & {
                [key: string]: Record<string, never>;
            };
            /** @description 流程自选审核人 Map<节点标识, 审核人列表> */
            processUsers?: {
                [key: string]: components["schemas"]["UserInfoBo"][];
            };
            /** @description 所属项目ID */
            projectId?: string;
            /** @description 后端处理类 */
            serviceClass?: string;
            /** @description 模板ID */
            templateId?: string;
        };
        /** @description 发起流程传输体 */
        StartWorkflowBoPmSourceMaterialBo: {
            /** @description 标段ID */
            bidId?: string;
            bo: components["schemas"]["PmSourceMaterialBo"];
            /** @description 流程表单数据 */
            formData: {
                empty?: boolean;
            } & {
                [key: string]: Record<string, never>;
            };
            /** @description 流程自选审核人 Map<节点标识, 审核人列表> */
            processUsers?: {
                [key: string]: components["schemas"]["UserInfoBo"][];
            };
            /** @description 所属项目ID */
            projectId?: string;
            /** @description 后端处理类 */
            serviceClass?: string;
            /** @description 模板ID */
            templateId?: string;
        };
        /** @description 发起流程传输体 */
        StartWorkflowBoPmSurveyAssigneeBo: {
            /** @description 标段ID */
            bidId?: string;
            bo: components["schemas"]["PmSurveyAssigneeBo"];
            /** @description 流程表单数据 */
            formData: {
                empty?: boolean;
            } & {
                [key: string]: Record<string, never>;
            };
            /** @description 流程自选审核人 Map<节点标识, 审核人列表> */
            processUsers?: {
                [key: string]: components["schemas"]["UserInfoBo"][];
            };
            /** @description 所属项目ID */
            projectId?: string;
            /** @description 后端处理类 */
            serviceClass?: string;
            /** @description 模板ID */
            templateId?: string;
        };
        /** @description 发起流程传输体 */
        StartWorkflowBoPmSurveyRecordBo: {
            /** @description 标段ID */
            bidId?: string;
            bo: components["schemas"]["PmSurveyRecordBo"];
            /** @description 流程表单数据 */
            formData: {
                empty?: boolean;
            } & {
                [key: string]: Record<string, never>;
            };
            /** @description 流程自选审核人 Map<节点标识, 审核人列表> */
            processUsers?: {
                [key: string]: components["schemas"]["UserInfoBo"][];
            };
            /** @description 所属项目ID */
            projectId?: string;
            /** @description 后端处理类 */
            serviceClass?: string;
            /** @description 模板ID */
            templateId?: string;
        };
        /** @description 发起流程传输体 */
        StartWorkflowBoPmTaskReviewBo: {
            /** @description 标段ID */
            bidId?: string;
            bo: components["schemas"]["PmTaskReviewBo"];
            /** @description 流程表单数据 */
            formData: {
                empty?: boolean;
            } & {
                [key: string]: Record<string, never>;
            };
            /** @description 流程自选审核人 Map<节点标识, 审核人列表> */
            processUsers?: {
                [key: string]: components["schemas"]["UserInfoBo"][];
            };
            /** @description 所属项目ID */
            projectId?: string;
            /** @description 后端处理类 */
            serviceClass?: string;
            /** @description 模板ID */
            templateId?: string;
        };
        /** @description 用户信息 */
        UserInfoBo: {
            /** @description 标段 ID，，作为审核人时需要传入所有的标段Id，以逗号分割。 */
            bidId?: string;
            /** @description 用户昵称 */
            nickName: string;
            /** @description 建管的项目 ID，作为审核人时需要传入所有的项目Id，以逗号分割。 */
            projectId?: string;
            /** @description 租户 ID,默认000000 */
            tenantId?: string;
            /** @description 用户 ID */
            userId: string;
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
    list_10: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmCollectTaskVo"];
                };
            };
        };
    };
    packages_1: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmCollectTaskBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmPlanNodeVo"];
                };
            };
        };
    };
    add_10: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmCollectTaskBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmCollectTask"];
                };
            };
        };
    };
    delete_10: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["QueryBo"];
            };
        };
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
    details_10: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["QueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmCollectTaskVo"];
                };
            };
        };
    };
    export_10: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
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
    importData_10: {
        parameters: {
            query: {
                /**
                 * @description 标段ID
                 * @example
                 */
                bidId?: string;
                /**
                 * @description 模块标识,全局唯一,用于获取不同模块导入日志
                 * @example
                 */
                modelId?: string;
                /**
                 * @description 项目id
                 * @example
                 */
                projectId: string;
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
                     * @description 导入文件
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
                    "*/*": components["schemas"]["RString"];
                };
            };
        };
    };
    importDataSave_10: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ImportDataByListBoPmCollectTaskImportVo"];
            };
        };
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
    importPreview_10: {
        parameters: {
            query?: never;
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
                     * @description 导入预览文件
                     * @example
                     */
                    file: string;
                };
            };
        };
        responses: {
            /** @description 解析后的ImportVo集合 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmCollectTaskImportVo"];
                };
            };
        };
    };
    importTemplate_10: {
        parameters: {
            query?: never;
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
                content?: never;
            };
        };
    };
    page_10: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["PageDataVoPmCollectTaskVo"];
                };
            };
        };
    };
    downloadPdf_10: {
        parameters: {
            query: {
                /** @example  */
                id: string;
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
                    "*/*": string;
                };
            };
        };
    };
    update_10: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmCollectTaskBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmCollectTask"];
                };
            };
        };
    };
    downloadWord_10: {
        parameters: {
            query: {
                /** @example  */
                id: string;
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
                    "*/*": string;
                };
            };
        };
    };
    agreeWorkFlow_10: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HandlerWorkFlowBoPmCollectTaskBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    refuseWorkFlow_10: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HandlerWorkFlowBoPmCollectTaskBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    startWorkFlow_10: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StartWorkflowBoPmCollectTaskBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    archive: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["PageDataVoPmDeliverableVo"];
                };
            };
        };
    };
    list_9: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmDeliverableVo"];
                };
            };
        };
    };
    print: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmDeliverableBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmDeliverableVersionVo"];
                };
            };
        };
    };
    add_9: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmDeliverableBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmDeliverable"];
                };
            };
        };
    };
    delete_9: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["QueryBo"];
            };
        };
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
    details_9: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["QueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmDeliverableVo"];
                };
            };
        };
    };
    export_9: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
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
    importData_9: {
        parameters: {
            query: {
                /**
                 * @description 标段ID
                 * @example
                 */
                bidId?: string;
                /**
                 * @description 模块标识,全局唯一,用于获取不同模块导入日志
                 * @example
                 */
                modelId?: string;
                /**
                 * @description 项目id
                 * @example
                 */
                projectId: string;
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
                     * @description 导入文件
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
                    "*/*": components["schemas"]["RString"];
                };
            };
        };
    };
    importDataSave_9: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ImportDataByListBoPmDeliverableImportVo"];
            };
        };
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
    importPreview_9: {
        parameters: {
            query?: never;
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
                     * @description 导入预览文件
                     * @example
                     */
                    file: string;
                };
            };
        };
        responses: {
            /** @description 解析后的ImportVo集合 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmDeliverableImportVo"];
                };
            };
        };
    };
    importTemplate_9: {
        parameters: {
            query?: never;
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
                content?: never;
            };
        };
    };
    page_9: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["PageDataVoPmDeliverableVo"];
                };
            };
        };
    };
    downloadPdf_9: {
        parameters: {
            query: {
                /** @example  */
                id: string;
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
                    "*/*": string;
                };
            };
        };
    };
    update_9: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmDeliverableBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmDeliverable"];
                };
            };
        };
    };
    downloadWord_9: {
        parameters: {
            query: {
                /** @example  */
                id: string;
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
                    "*/*": string;
                };
            };
        };
    };
    agreeWorkFlow_9: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HandlerWorkFlowBoPmDeliverableBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    refuseWorkFlow_9: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HandlerWorkFlowBoPmDeliverableBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    startWorkFlow_9: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StartWorkflowBoPmDeliverableBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    version_1: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmDeliverableBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmDeliverableVo"];
                };
            };
        };
    };
    versions: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmDeliverableBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmDeliverableVersionVo"];
                };
            };
        };
    };
    list_8: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmEngineeringVo"];
                };
            };
        };
    };
    export_8: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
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
    importData_8: {
        parameters: {
            query: {
                /**
                 * @description 标段ID
                 * @example
                 */
                bidId?: string;
                /**
                 * @description 模块标识,全局唯一,用于获取不同模块导入日志
                 * @example
                 */
                modelId?: string;
                /**
                 * @description 项目id
                 * @example
                 */
                projectId: string;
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
                     * @description 导入文件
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
                    "*/*": components["schemas"]["RString"];
                };
            };
        };
    };
    importDataSave_8: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ImportDataByListBoPmEngineeringImportVo"];
            };
        };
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
    importPreview_8: {
        parameters: {
            query?: never;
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
                     * @description 导入预览文件
                     * @example
                     */
                    file: string;
                };
            };
        };
        responses: {
            /** @description 解析后的ImportVo集合 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmEngineeringImportVo"];
                };
            };
        };
    };
    importTemplate_8: {
        parameters: {
            query?: never;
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
                content?: never;
            };
        };
    };
    downloadPdf_8: {
        parameters: {
            query: {
                /** @example  */
                id: string;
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
                    "*/*": string;
                };
            };
        };
    };
    downloadWord_8: {
        parameters: {
            query: {
                /** @example  */
                id: string;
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
                    "*/*": string;
                };
            };
        };
    };
    agreeWorkFlow_8: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HandlerWorkFlowBoPmEngineeringBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    refuseWorkFlow_8: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HandlerWorkFlowBoPmEngineeringBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    startWorkFlow_8: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StartWorkflowBoPmEngineeringBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    index: {
        parameters: {
            query?: never;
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
    list_7: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmPlanNodeVo"];
                };
            };
        };
    };
    savePackage: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmPlanNodePackageBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmPlanNode"];
                };
            };
        };
    };
    saveTask: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmPlanNodeTaskBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmPlanNode"];
                };
            };
        };
    };
    assignees: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmTaskAssigneeBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmTaskHandleVo"];
                };
            };
        };
    };
    handle: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmTaskHandleBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmTaskHandleVo"];
                };
            };
        };
    };
    tree: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmPlanNodeBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmPlanNodeVo"];
                };
            };
        };
    };
    add_7: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmPlanNodeBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmPlanNode"];
                };
            };
        };
    };
    delete_7: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["QueryBo"];
            };
        };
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
    details_7: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["QueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmPlanNodeVo"];
                };
            };
        };
    };
    export_7: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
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
    importData_7: {
        parameters: {
            query: {
                /**
                 * @description 标段ID
                 * @example
                 */
                bidId?: string;
                /**
                 * @description 模块标识,全局唯一,用于获取不同模块导入日志
                 * @example
                 */
                modelId?: string;
                /**
                 * @description 项目id
                 * @example
                 */
                projectId: string;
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
                     * @description 导入文件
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
                    "*/*": components["schemas"]["RString"];
                };
            };
        };
    };
    importDataSave_7: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ImportDataByListBoPmPlanNodeImportVo"];
            };
        };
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
    importPreview_7: {
        parameters: {
            query?: never;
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
                     * @description 导入预览文件
                     * @example
                     */
                    file: string;
                };
            };
        };
        responses: {
            /** @description 解析后的ImportVo集合 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmPlanNodeImportVo"];
                };
            };
        };
    };
    importTemplate_7: {
        parameters: {
            query?: never;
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
                content?: never;
            };
        };
    };
    page_7: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["PageDataVoPmPlanNodeVo"];
                };
            };
        };
    };
    downloadPdf_7: {
        parameters: {
            query: {
                /** @example  */
                id: string;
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
                    "*/*": string;
                };
            };
        };
    };
    update_7: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmPlanNodeBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmPlanNode"];
                };
            };
        };
    };
    downloadWord_7: {
        parameters: {
            query: {
                /** @example  */
                id: string;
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
                    "*/*": string;
                };
            };
        };
    };
    agreeWorkFlow_7: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HandlerWorkFlowBoPmPlanNodeBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    refuseWorkFlow_7: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HandlerWorkFlowBoPmPlanNodeBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    startWorkFlow_7: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StartWorkflowBoPmPlanNodeBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    list_6: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmProjectVo"];
                };
            };
        };
    };
    export_6: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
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
    importData_6: {
        parameters: {
            query: {
                /**
                 * @description 标段ID
                 * @example
                 */
                bidId?: string;
                /**
                 * @description 模块标识,全局唯一,用于获取不同模块导入日志
                 * @example
                 */
                modelId?: string;
                /**
                 * @description 项目id
                 * @example
                 */
                projectId: string;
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
                     * @description 导入文件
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
                    "*/*": components["schemas"]["RString"];
                };
            };
        };
    };
    importDataSave_6: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ImportDataByListBoPmProjectImportVo"];
            };
        };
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
    importPreview_6: {
        parameters: {
            query?: never;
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
                     * @description 导入预览文件
                     * @example
                     */
                    file: string;
                };
            };
        };
        responses: {
            /** @description 解析后的ImportVo集合 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmProjectImportVo"];
                };
            };
        };
    };
    importTemplate_6: {
        parameters: {
            query?: never;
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
                content?: never;
            };
        };
    };
    downloadPdf_6: {
        parameters: {
            query: {
                /** @example  */
                id: string;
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
                    "*/*": string;
                };
            };
        };
    };
    downloadWord_6: {
        parameters: {
            query: {
                /** @example  */
                id: string;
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
                    "*/*": string;
                };
            };
        };
    };
    agreeWorkFlow_6: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HandlerWorkFlowBoPmProjectBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    refuseWorkFlow_6: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HandlerWorkFlowBoPmProjectBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    startWorkFlow_6: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StartWorkflowBoPmProjectBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    current: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmProjectSpecialtySaveBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmProjectTeamVo"];
                };
            };
        };
    };
    list_5: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmProjectSpecialtyVo"];
                };
            };
        };
    };
    save_1: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmProjectSpecialtySaveBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmProjectTeamVo"];
                };
            };
        };
    };
    add_5: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmProjectSpecialtyBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmProjectSpecialty"];
                };
            };
        };
    };
    delete_5: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["QueryBo"];
            };
        };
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
    details_5: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["QueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmProjectSpecialtyVo"];
                };
            };
        };
    };
    export_5: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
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
    importData_5: {
        parameters: {
            query: {
                /**
                 * @description 标段ID
                 * @example
                 */
                bidId?: string;
                /**
                 * @description 模块标识,全局唯一,用于获取不同模块导入日志
                 * @example
                 */
                modelId?: string;
                /**
                 * @description 项目id
                 * @example
                 */
                projectId: string;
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
                     * @description 导入文件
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
                    "*/*": components["schemas"]["RString"];
                };
            };
        };
    };
    importDataSave_5: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ImportDataByListBoPmProjectSpecialtyImportVo"];
            };
        };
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
    importPreview_5: {
        parameters: {
            query?: never;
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
                     * @description 导入预览文件
                     * @example
                     */
                    file: string;
                };
            };
        };
        responses: {
            /** @description 解析后的ImportVo集合 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmProjectSpecialtyImportVo"];
                };
            };
        };
    };
    importTemplate_5: {
        parameters: {
            query?: never;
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
                content?: never;
            };
        };
    };
    page_5: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["PageDataVoPmProjectSpecialtyVo"];
                };
            };
        };
    };
    downloadPdf_5: {
        parameters: {
            query: {
                /** @example  */
                id: string;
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
                    "*/*": string;
                };
            };
        };
    };
    update_5: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmProjectSpecialtyBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmProjectSpecialty"];
                };
            };
        };
    };
    downloadWord_5: {
        parameters: {
            query: {
                /** @example  */
                id: string;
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
                    "*/*": string;
                };
            };
        };
    };
    agreeWorkFlow_5: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HandlerWorkFlowBoPmProjectSpecialtyBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    refuseWorkFlow_5: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HandlerWorkFlowBoPmProjectSpecialtyBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    startWorkFlow_5: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StartWorkflowBoPmProjectSpecialtyBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    list_4: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmProvideTaskVo"];
                };
            };
        };
    };
    packages: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmProvideTaskBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmPlanNodeVo"];
                };
            };
        };
    };
    add_4: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmProvideTaskBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmProvideTask"];
                };
            };
        };
    };
    delete_4: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["QueryBo"];
            };
        };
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
    details_4: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["QueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmProvideTaskVo"];
                };
            };
        };
    };
    export_4: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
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
    importData_4: {
        parameters: {
            query: {
                /**
                 * @description 标段ID
                 * @example
                 */
                bidId?: string;
                /**
                 * @description 模块标识,全局唯一,用于获取不同模块导入日志
                 * @example
                 */
                modelId?: string;
                /**
                 * @description 项目id
                 * @example
                 */
                projectId: string;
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
                     * @description 导入文件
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
                    "*/*": components["schemas"]["RString"];
                };
            };
        };
    };
    importDataSave_4: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ImportDataByListBoPmProvideTaskImportVo"];
            };
        };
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
    importPreview_4: {
        parameters: {
            query?: never;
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
                     * @description 导入预览文件
                     * @example
                     */
                    file: string;
                };
            };
        };
        responses: {
            /** @description 解析后的ImportVo集合 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmProvideTaskImportVo"];
                };
            };
        };
    };
    importTemplate_4: {
        parameters: {
            query?: never;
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
                content?: never;
            };
        };
    };
    page_4: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["PageDataVoPmProvideTaskVo"];
                };
            };
        };
    };
    downloadPdf_4: {
        parameters: {
            query: {
                /** @example  */
                id: string;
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
                    "*/*": string;
                };
            };
        };
    };
    update_4: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmProvideTaskBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmProvideTask"];
                };
            };
        };
    };
    downloadWord_4: {
        parameters: {
            query: {
                /** @example  */
                id: string;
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
                    "*/*": string;
                };
            };
        };
    };
    agreeWorkFlow_4: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HandlerWorkFlowBoPmProvideTaskBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    refuseWorkFlow_4: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HandlerWorkFlowBoPmProvideTaskBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    startWorkFlow_4: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StartWorkflowBoPmProvideTaskBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    list_3: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmSourceMaterialVo"];
                };
            };
        };
    };
    register: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmSourceMaterialRegisterBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmSourceMaterialVo"];
                };
            };
        };
    };
    add_3: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmSourceMaterialBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmSourceMaterial"];
                };
            };
        };
    };
    delete_3: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["QueryBo"];
            };
        };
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
    details_3: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["QueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmSourceMaterialVo"];
                };
            };
        };
    };
    export_3: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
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
    importData_3: {
        parameters: {
            query: {
                /**
                 * @description 标段ID
                 * @example
                 */
                bidId?: string;
                /**
                 * @description 模块标识,全局唯一,用于获取不同模块导入日志
                 * @example
                 */
                modelId?: string;
                /**
                 * @description 项目id
                 * @example
                 */
                projectId: string;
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
                     * @description 导入文件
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
                    "*/*": components["schemas"]["RString"];
                };
            };
        };
    };
    importDataSave_3: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ImportDataByListBoPmSourceMaterialImportVo"];
            };
        };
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
    importPreview_3: {
        parameters: {
            query?: never;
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
                     * @description 导入预览文件
                     * @example
                     */
                    file: string;
                };
            };
        };
        responses: {
            /** @description 解析后的ImportVo集合 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmSourceMaterialImportVo"];
                };
            };
        };
    };
    importTemplate_3: {
        parameters: {
            query?: never;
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
                content?: never;
            };
        };
    };
    page_3: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["PageDataVoPmSourceMaterialVo"];
                };
            };
        };
    };
    downloadPdf_3: {
        parameters: {
            query: {
                /** @example  */
                id: string;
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
                    "*/*": string;
                };
            };
        };
    };
    update_3: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmSourceMaterialBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmSourceMaterial"];
                };
            };
        };
    };
    downloadWord_3: {
        parameters: {
            query: {
                /** @example  */
                id: string;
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
                    "*/*": string;
                };
            };
        };
    };
    agreeWorkFlow_3: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HandlerWorkFlowBoPmSourceMaterialBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    refuseWorkFlow_3: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HandlerWorkFlowBoPmSourceMaterialBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    startWorkFlow_3: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StartWorkflowBoPmSourceMaterialBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    version: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmSourceFileVersionBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmSourceFileVersionVo"];
                };
            };
        };
    };
    list_11: {
        parameters: {
            query?: never;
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
                    "*/*": components["schemas"]["RListPmSpecialtyVo"];
                };
            };
        };
    };
    list_2: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmSurveyAssigneeVo"];
                };
            };
        };
    };
    notifyAgain: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmSurveyAssigneeBo"];
            };
        };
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
    save: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmSurveyAssigneeBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListLong"];
                };
            };
        };
    };
    add_2: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmSurveyAssigneeBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmSurveyAssignee"];
                };
            };
        };
    };
    delete_2: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["QueryBo"];
            };
        };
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
    details_2: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["QueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmSurveyAssigneeVo"];
                };
            };
        };
    };
    export_2: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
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
    importData_2: {
        parameters: {
            query: {
                /**
                 * @description 标段ID
                 * @example
                 */
                bidId?: string;
                /**
                 * @description 模块标识,全局唯一,用于获取不同模块导入日志
                 * @example
                 */
                modelId?: string;
                /**
                 * @description 项目id
                 * @example
                 */
                projectId: string;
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
                     * @description 导入文件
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
                    "*/*": components["schemas"]["RString"];
                };
            };
        };
    };
    importDataSave_2: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ImportDataByListBoPmSurveyAssigneeImportVo"];
            };
        };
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
    importPreview_2: {
        parameters: {
            query?: never;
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
                     * @description 导入预览文件
                     * @example
                     */
                    file: string;
                };
            };
        };
        responses: {
            /** @description 解析后的ImportVo集合 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmSurveyAssigneeImportVo"];
                };
            };
        };
    };
    importTemplate_2: {
        parameters: {
            query?: never;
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
                content?: never;
            };
        };
    };
    page_2: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["PageDataVoPmSurveyAssigneeVo"];
                };
            };
        };
    };
    downloadPdf_2: {
        parameters: {
            query: {
                /** @example  */
                id: string;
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
                    "*/*": string;
                };
            };
        };
    };
    update_2: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmSurveyAssigneeBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmSurveyAssignee"];
                };
            };
        };
    };
    downloadWord_2: {
        parameters: {
            query: {
                /** @example  */
                id: string;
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
                    "*/*": string;
                };
            };
        };
    };
    agreeWorkFlow_2: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HandlerWorkFlowBoPmSurveyAssigneeBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    refuseWorkFlow_2: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HandlerWorkFlowBoPmSurveyAssigneeBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    startWorkFlow_2: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StartWorkflowBoPmSurveyAssigneeBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    list_1: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmSurveyRecordVo"];
                };
            };
        };
    };
    add_1: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmSurveyRecordBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmSurveyRecord"];
                };
            };
        };
    };
    delete_1: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["QueryBo"];
            };
        };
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
    details_1: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["QueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmSurveyRecordVo"];
                };
            };
        };
    };
    export_1: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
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
    importData_1: {
        parameters: {
            query: {
                /**
                 * @description 标段ID
                 * @example
                 */
                bidId?: string;
                /**
                 * @description 模块标识,全局唯一,用于获取不同模块导入日志
                 * @example
                 */
                modelId?: string;
                /**
                 * @description 项目id
                 * @example
                 */
                projectId: string;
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
                     * @description 导入文件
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
                    "*/*": components["schemas"]["RString"];
                };
            };
        };
    };
    importDataSave_1: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ImportDataByListBoPmSurveyRecordImportVo"];
            };
        };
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
    importPreview_1: {
        parameters: {
            query?: never;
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
                     * @description 导入预览文件
                     * @example
                     */
                    file: string;
                };
            };
        };
        responses: {
            /** @description 解析后的ImportVo集合 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmSurveyRecordImportVo"];
                };
            };
        };
    };
    importTemplate_1: {
        parameters: {
            query?: never;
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
                content?: never;
            };
        };
    };
    page_1: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["PageDataVoPmSurveyRecordVo"];
                };
            };
        };
    };
    downloadPdf_1: {
        parameters: {
            query: {
                /** @example  */
                id: string;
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
                    "*/*": string;
                };
            };
        };
    };
    update_1: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmSurveyRecordBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmSurveyRecord"];
                };
            };
        };
    };
    downloadWord_1: {
        parameters: {
            query: {
                /** @example  */
                id: string;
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
                    "*/*": string;
                };
            };
        };
    };
    agreeWorkFlow_1: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HandlerWorkFlowBoPmSurveyRecordBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    refuseWorkFlow_1: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HandlerWorkFlowBoPmSurveyRecordBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    startWorkFlow_1: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StartWorkflowBoPmSurveyRecordBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    list: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmTaskReviewVo"];
                };
            };
        };
    };
    reply: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmTaskReplyBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmTaskReviewVo"];
                };
            };
        };
    };
    add: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmTaskReviewBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmTaskReview"];
                };
            };
        };
    };
    delete: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["QueryBo"];
            };
        };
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
    details: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["QueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmTaskReviewVo"];
                };
            };
        };
    };
    export: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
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
    importData: {
        parameters: {
            query: {
                /**
                 * @description 标段ID
                 * @example
                 */
                bidId?: string;
                /**
                 * @description 模块标识,全局唯一,用于获取不同模块导入日志
                 * @example
                 */
                modelId?: string;
                /**
                 * @description 项目id
                 * @example
                 */
                projectId: string;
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
                     * @description 导入文件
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
                    "*/*": components["schemas"]["RString"];
                };
            };
        };
    };
    importDataSave: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ImportDataByListBoPmTaskReviewImportVo"];
            };
        };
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
    importPreview: {
        parameters: {
            query?: never;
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
                     * @description 导入预览文件
                     * @example
                     */
                    file: string;
                };
            };
        };
        responses: {
            /** @description 解析后的ImportVo集合 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListPmTaskReviewImportVo"];
                };
            };
        };
    };
    importTemplate: {
        parameters: {
            query?: never;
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
                content?: never;
            };
        };
    };
    page: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageQueryBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["PageDataVoPmTaskReviewVo"];
                };
            };
        };
    };
    downloadPdf: {
        parameters: {
            query: {
                /** @example  */
                id: string;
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
                    "*/*": string;
                };
            };
        };
    };
    update: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PmTaskReviewBo"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RPmTaskReview"];
                };
            };
        };
    };
    downloadWord: {
        parameters: {
            query: {
                /** @example  */
                id: string;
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
                    "*/*": string;
                };
            };
        };
    };
    agreeWorkFlow: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HandlerWorkFlowBoPmTaskReviewBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    refuseWorkFlow: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HandlerWorkFlowBoPmTaskReviewBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    startWorkFlow: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StartWorkflowBoPmTaskReviewBo"];
            };
        };
        responses: {
            /** @description 流程实例信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RStartProcessInstanceVo"];
                };
            };
        };
    };
    getConfig: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /**
                 * @description 配置文件名称
                 * @example
                 */
                configName: string;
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
                    "*/*": components["schemas"]["RJsonNode"];
                };
            };
        };
    };
}
