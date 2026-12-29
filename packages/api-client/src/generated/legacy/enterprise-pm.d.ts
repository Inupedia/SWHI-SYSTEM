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
        /**
         * 分页查询项目成果交付归档列表
         * @description 分页查询项目成果交付归档列表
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
        /**
         * 只读打印指定成果版本
         * @description 只读打印指定成果版本
         *     只读指定版本文件编号，不改变版本号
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
                    "application/json": components["schemas"]["PmDeliverableBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmDeliverableVersionVo"];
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
        /**
         * 专业负责人上传或修订成果新版本
         * @description 专业负责人上传或修订成果新版本
         *     提交后进入待处理列表，不覆盖历史版本，也不改变历史交付/归档锁定版本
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
                    "application/json": components["schemas"]["PmDeliverableBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmDeliverableVo"];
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
    "/api/v1/ext/pm/deliverable/versions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查看成果全部历史版本（新版本在前）
         * @description 查看成果全部历史版本（新版本在前）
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
                    "application/json": components["schemas"]["PmDeliverableBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RListPmDeliverableVersionVo"];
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
         * @description 探活并回显当前登录用户
         *     无 Query、无 Body。成功示例：{"code":200,"msg":"操作成功","data":"hello sw-pm"}
         */
        get: {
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
                        "application/json": components["schemas"]["RString"];
                    };
                };
            };
        };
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
    "/api/v1/ext/pm/map/layer/add": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 新建图层或子图层
         * @description 新建图层或子图层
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
                    "application/json": components["schemas"]["PmMapLayerBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmMapLayerVo"];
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
    "/api/v1/ext/pm/map/layer/delete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 删除空图层
         * @description 删除空图层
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
                    "application/json": components["schemas"]["PmMapLayerBo"];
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
    "/api/v1/ext/pm/map/layer/import": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 向图层导入 GeoJSON 或图片
         * @description 向图层导入 GeoJSON 或图片
         *     importType 为 GEOJSON 或 IMAGE；未提供配准范围的图片标记为示意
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
                    "application/json": components["schemas"]["PmMapImportBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmMapImportVo"];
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
    "/api/v1/ext/pm/map/layer/reorder": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 调整同级图层叠加顺序
         * @description 调整同级图层叠加顺序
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
                    "application/json": components["schemas"]["PmMapLayerBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RListPmMapLayerVo"];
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
    "/api/v1/ext/pm/map/layer/tree": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询图层树
         * @description 查询图层树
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
                    "application/json": components["schemas"]["PmMapLayerBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RListPmMapLayerVo"];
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
    "/api/v1/ext/pm/map/layer/update": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 修改图层名称、显隐、透明度和可写状态
         * @description 修改图层名称、显隐、透明度和可写状态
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
                    "application/json": components["schemas"]["PmMapLayerBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmMapLayerVo"];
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
    "/api/v1/ext/pm/map/link/add": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 添加空间对象关联
         * @description 添加空间对象关联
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
                    "application/json": components["schemas"]["PmMapLinkBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmMapObjectLink"];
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
    "/api/v1/ext/pm/map/link/bySource": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询业务记录已关联的空间对象
         * @description 查询业务记录已关联的空间对象
         *     用于业务详情回显和地图定位，无关联时返回待关联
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
                    "application/json": components["schemas"]["PmMapLinkBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmMapSourceLinksVo"];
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
    "/api/v1/ext/pm/map/link/catalog": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询可关联的业务目录
         * @description 查询可关联的业务目录
         *     module 为 TASK、FIELD 或 MATERIAL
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
                    "application/json": components["schemas"]["PmMapLinkBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmMapLinkNodeVo"];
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
    "/api/v1/ext/pm/map/link/remove": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 解除空间对象关联
         * @description 解除空间对象关联
         *     只删除关联关系，原业务记录和附件保留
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
                    "application/json": components["schemas"]["PmMapLinkBo"];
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
    "/api/v1/ext/pm/map/object/add": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 新增空间对象
         * @description 新增空间对象
         *     geometry 为 GeoJSON Point、LineString 或 Polygon；相同 requestId 重复提交返回已创建对象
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
                    "application/json": components["schemas"]["PmMapObjectBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmMapObjectVo"];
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
    "/api/v1/ext/pm/map/object/delete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 删除空间对象及其关联
         * @description 删除空间对象及其关联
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
                    "application/json": components["schemas"]["PmMapObjectBo"];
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
    "/api/v1/ext/pm/map/object/detail": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询空间对象详情
         * @description 查询空间对象详情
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
                    "application/json": components["schemas"]["PmMapObjectBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmMapObjectVo"];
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
    "/api/v1/ext/pm/map/object/links": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询空间对象的三棵关联树
         * @description 查询空间对象的三棵关联树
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
                    "application/json": components["schemas"]["PmMapLinkBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmMapLinkTreeVo"];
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
    "/api/v1/ext/pm/map/object/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询项目阶段的空间对象
         * @description 查询项目阶段的空间对象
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
                    "application/json": components["schemas"]["PmMapObjectBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RListPmMapObjectVo"];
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
    "/api/v1/ext/pm/map/object/update": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 修改空间对象属性或几何
         * @description 修改空间对象属性或几何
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
                    "application/json": components["schemas"]["PmMapObjectBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmMapObjectVo"];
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
    "/api/v1/ext/pm/map/space/detail": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询项目阶段空间地图
         * @description 查询项目阶段空间地图
         *     返回阶段信息、图层树、对象清单、初始视野和当前用户可用操作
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
                        "application/json": components["schemas"]["RPmMapSpaceVo"];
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
        /**
         * 保存专业工作包
         * @description 保存专业工作包
         *     保存后按类型自动进入对应业务线流转，负责人自动从团队抄录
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
                    "application/json": components["schemas"]["PmPlanNodePackageBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmPlanNode"];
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
    "/api/v1/ext/pm/planNode/task": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 保存设计子任务
         * @description 保存设计子任务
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
                    "application/json": components["schemas"]["PmPlanNodeTaskBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmPlanNode"];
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
    "/api/v1/ext/pm/planNode/task/assignees": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 指定设计人、校核人、审查人
         * @description 指定设计人、校核人、审查人
         *     同一人不能兼任两角，保存后状态变为设计中并发送站内通知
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
                    "application/json": components["schemas"]["PmTaskAssigneeBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmTaskHandleVo"];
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
        /**
         * 设计任务办理（提交或退回）
         * @description 设计任务办理（提交或退回）
         *     退回时写入校审记录并通知设计人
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
                    "application/json": components["schemas"]["PmTaskHandleBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmTaskHandleVo"];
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
        /**
         * 查看项目整棵策划树
         * @description 查看项目整棵策划树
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
         * 新增分组/时间控制节点/里程碑
         * @description 新增分组/时间控制节点/里程碑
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
                        "application/json": components["schemas"]["RPmPlanNode"];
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
         * 删除空分组
         * @description 删除空分组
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
         * 查看策划节点详情
         * @description 查看策划节点详情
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
                        "application/json": components["schemas"]["RPmPlanNodeVo"];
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
         * 分页查询策划节点
         * @description 分页查询策划节点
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
                        "application/json": components["schemas"]["PageDataVoPmPlanNodeVo"];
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
         * 修改分组/时间控制节点/里程碑
         * @description 修改分组/时间控制节点/里程碑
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
                        "application/json": components["schemas"]["RPmPlanNode"];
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
         * 在工程下建立项目（保存立项草稿）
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
    "/api/v1/ext/pm/project/v1/approverCandidates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询自定义负责审批候选人
         * @description 查询自定义负责审批候选人
         *     返回编制人所在部门及所属公司的负责人。可传 compilerUserId 或项目 id，缺省为当前用户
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
                        "application/json": components["schemas"]["RListPmApproverCandidateVo"];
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
    "/api/v1/ext/pm/project/v1/designStageOptions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询任务单设计阶段选项
         * @description 查询任务单设计阶段选项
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
                        "application/json": components["schemas"]["RListString"];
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
         * 同意立项审批
         * @description 同意立项审批
         *     调用流程引擎同意当前待办任务，并实时拉取同步最新审批状态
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
                    "application/json": components["schemas"]["HandlerWorkFlowBoPmProjectBo"];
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
    "/api/v1/ext/pm/project/v1/workflow/callback": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 流程引擎 HTTP 触发器回调
         * @description 流程引擎 HTTP 触发器回调
         *     供 ydjm-workflow-service 的 TriggerServiceTask 节点回调，使用 X-Workflow-Secret 请求头鉴权
         */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-Workflow-Secret"?: string;
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PmWorkflowCallbackBo"];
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
    "/api/v1/ext/pm/project/v1/workflow/detail": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询立项流程实例详情
         * @description 查询立项流程实例详情
         *     返回流程审批进度、历史意见以及当前用户的按钮操作权限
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
                    "application/json": components["schemas"]["PmWorkflowInstanceBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RInstanceDetailVo"];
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
         * 拒绝或驳回立项审批
         * @description 拒绝或驳回立项审批
         *     调用流程引擎拒绝当前待办任务，并实时拉取同步最新审批状态（3-拒绝 / 5-驳回）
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
                    "application/json": components["schemas"]["HandlerWorkFlowBoPmProjectBo"];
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
         * 发起立项审批流程
         * @description 发起立项审批流程
         *     与 Lowcode 工作流协议对齐；支持从请求体、请求头 templateId 或系统默认配置解析流程模板，自动写入项目核心变量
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
                    "application/json": components["schemas"]["StartWorkflowBoPmProjectBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RStartProcessInstanceVo"];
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
    "/api/v1/ext/pm/project/v1/workflow/sync": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 同步立项流程状态
         * @description 同步立项流程状态
         *     主动向流程引擎查询最新实例状态并回写 pm_project.verify_status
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
                    "application/json": components["schemas"]["PmWorkflowInstanceBo"];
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
        /**
         * 查看当前在用项目团队
         * @description 查看当前在用项目团队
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
                        "application/json": components["schemas"]["RPmProjectTeamVo"];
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
        /**
         * 保存项目参与专业及唯一有效负责人
         * @description 保存项目参与专业及唯一有效负责人
         *     仅设总可操作，更换负责人保留历史离任记录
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
                        "application/json": components["schemas"]["RPmProjectTeamVo"];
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
    "/api/v1/ext/pm/projectStage/add": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 追加项目建设阶段
         * @description 追加项目建设阶段
         *     由设总追加，可附带本阶段工程范围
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
                    "application/json": components["schemas"]["PmProjectStageBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmProjectStageVo"];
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
    "/api/v1/ext/pm/projectStage/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询项目建设阶段
         * @description 查询项目建设阶段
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
                    "application/json": components["schemas"]["PmProjectStageBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RListPmProjectStageVo"];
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
    "/api/v1/ext/pm/sourceFolder/move": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 移动材料目录
         * @description 移动材料目录
         *     移动到同一阶段的另一目录下，parentId 为空时移为顶级目录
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
        /**
         * 登记来源材料
         * @description 登记来源材料
         *     选择目录继承商务/设计分类，拆分目录归类、业务用途、文件形式，至少上传一个文件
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
                    "application/json": components["schemas"]["PmSourceMaterialRegisterBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmSourceMaterialVo"];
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
         * 删除来源材料
         * @description 删除来源材料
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
         * 查看来源材料详情及全部文件版本
         * @description 查看来源材料详情及全部文件版本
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
                        "application/json": components["schemas"]["RPmSourceMaterialVo"];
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
         * 分页查询来源材料列表
         * @description 分页查询来源材料列表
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
                        "application/json": components["schemas"]["PageDataVoPmSourceMaterialVo"];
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
        /**
         * 来源文件换版
         * @description 来源文件换版
         *     版本号递增，保留历史版本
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
                    "application/json": components["schemas"]["PmSourceFileVersionBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmSourceFileVersionVo"];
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
    "/api/v1/ext/pm/specialty/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 查询可选专业字典（pm_specialty）
         * @description 查询可选专业字典（pm_specialty）
         */
        get: {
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
                        "application/json": components["schemas"]["RListPmSpecialtyVo"];
                    };
                };
            };
        };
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
        /**
         * 设总一键踏勘再通知（第 2 次通知留痕，不重复建工作包）
         * @description 设总一键踏勘再通知（第 2 次通知留痕，不重复建工作包）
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
                        "application/json": components["schemas"]["RPmSurveyNotifyLogVo"];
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
        /**
         * 专业负责人选择踏勘人员并发送第 1 次通知
         * @description 专业负责人选择踏勘人员并发送第 1 次通知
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
                        "application/json": components["schemas"]["RListLong"];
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
         * 踏勘人员填写独立踏勘记录（支持经纬度与附件）
         * @description 踏勘人员填写独立踏勘记录（支持经纬度与附件）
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
                    "application/json": components["schemas"]["PmSurveyRecordBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmSurveyRecord"];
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
         * 分页查看踏勘记录列表
         * @description 分页查看踏勘记录列表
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
                        "application/json": components["schemas"]["PageDataVoPmSurveyRecordVo"];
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
        /**
         * 设计人填写校审整改回复
         * @description 设计人填写校审整改回复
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
                    "application/json": components["schemas"]["PmTaskReplyBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmTaskReviewVo"];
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
         * 查看单条校审记录详情
         * @description 查看单条校审记录详情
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
                        "application/json": components["schemas"]["RPmTaskReviewVo"];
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
         * 分页查看子任务各轮校审意见与整改回复
         * @description 分页查看子任务各轮校审意见与整改回复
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
                        "application/json": components["schemas"]["PageDataVoPmTaskReviewVo"];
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
    "/api/v1/ext/pm/workbench/done/page": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 分页查询我的已办事项
         * @description 分页查询我的已办事项
         *     按最近更新时间倒序排列，支持项目、关键字、事项类型、状态、优先级筛选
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
                    "application/json": components["schemas"]["PmWorkbenchQueryBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["PageDataVoPmWorkbenchItemVo"];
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
    "/api/v1/ext/pm/workbench/items": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询工作台待办/已办事项列表
         * @description 查询工作台待办/已办事项列表
         *     全量聚合设计校审、踏勘、跨专业交接、成果交付、时间调整与会议事项，提供办理期限与逾期状态，支持 category=TODO/DONE/ALL 切换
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
                    "application/json": components["schemas"]["PmWorkbenchQueryBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RListPmWorkbenchItemVo"];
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
    "/api/v1/ext/pm/workbench/summary": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 查询工作台概览统计
         * @description 查询工作台概览统计
         *     返回我的待办、已办、已逾期、未来 N 天到期（默认 7 天）及项目阶段组数量统计，支持项目/关键字/类型/优先级联动筛选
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
                    "application/json": components["schemas"]["PmWorkbenchQueryBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RPmWorkbenchSummaryVo"];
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
    "/api/v1/ext/pm/workbench/todo/page": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 分页查询我的待办事项
         * @description 分页查询我的待办事项
         *     按逾期与办理期限紧急度排序，支持项目、关键字、事项类型、状态、优先级、期限状态筛选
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
                    "application/json": components["schemas"]["PmWorkbenchQueryBo"];
                };
            };
            responses: {
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["PageDataVoPmWorkbenchItemVo"];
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
        AttachmentBo: {
            /** @description 名称 */
            name?: string;
            /** @description 存储ID */
            ossId?: string;
            /** @description 类型 */
            type?: string;
            /** @description 地址 */
            url?: string;
        };
        CommentBo: {
            /** @description 附件信息 */
            attachments?: components["schemas"]["AttachmentBo"][];
            /** @description 评论 */
            comment?: string;
            /** @description 创建时间 */
            createTime?: string;
            /** @description 用户昵称 */
            nickName?: string;
            /** @description 意见 */
            opinion?: string;
            /** @description 签名信息 */
            signInfo?: string;
            /** @description 用户id */
            userId?: string;
        };
        /** @description 单个查询条件DTO */
        ConditionBo: {
            /** @description 字段名 */
            field?: string;
            /** @description 操作符（eq/like/between等） */
            operator?: string;
            /** @description 字段值 */
            value?: Record<string, never>;
        };
        ExternSetting: {
            /** @description 模板管理人员或者部门 */
            admin?: components["schemas"]["UserInfo"][];
            /** @description 是否打印 */
            customPrint?: boolean;
            /** @description 支持取消 */
            enableCancel?: boolean;
            /** @description 支持签名 */
            enableSign?: boolean;
            /** @description 通知方式 */
            notify?: components["schemas"]["TemplateNotify"];
            /** @description 模板很长 */
            printTemplate?: string;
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
            /** @description 业务BO（低代码业务模块的新增/修改入参） */
            bo: components["schemas"]["PmProjectBo"];
            /** @description 审批意见 */
            comments?: string;
            /** @description 表单数据 */
            formData?: components["schemas"]["JSONObject"];
            /** @description 流程实例ID（必填） */
            processInstanceId?: string;
            /** @description 签名信息 */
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
        InstanceDetailVo: {
            /** @description 自定义ID */
            busKey?: string;
            /** @description 外部设置 */
            externSetting?: components["schemas"]["ExternSetting"];
            /** @description 完成时间 */
            finishTime?: string;
            /** @description 表单值 */
            formData?: components["schemas"]["JSONObject"];
            /** @description 表单项 */
            formItems?: components["schemas"]["JSONObject"][];
            /** @description 流程实例ID */
            instanceId?: string;
            /** @description logo */
            logo?: string;
            /** @description 按钮权限 */
            operationPerm?: components["schemas"]["OperationPerm"];
            /** @description 模板很长 */
            printTemplate?: string;
            /** @description 流程模板实例ID */
            processDefinitionId?: string;
            /** @description 表单名称 */
            processDefName?: string;
            /** @description 流程进展 */
            progress?: components["schemas"]["InstanceProgress"][];
            /** @description 发起时间 */
            startTime?: string;
            /** @description 发起人 */
            staterUser?: components["schemas"]["WorkflowUserInfoVO"];
            /** @description 流程状态，1-正在处理，2-撤销，3-拒绝，4-已结束,5-驳回 */
            status?: string;
            /** @description 当前节点的任务ID */
            taskId?: string;
            /** @description 流程模板ID,用于查询流程模板详情 */
            templateId?: string;
            /** @description 流程版本号 */
            version?: number;
        };
        InstanceProgress: {
            /** @description 审批模式,AND-并签，OR-或签，NEXT-顺序签 */
            approvalMode?: string;
            /** @description 抄送用户 */
            ccUsers?: components["schemas"]["WorkflowUserInfoVO"][];
            /** @description 描述 */
            desc?: string;
            /** @description 完成时间 */
            finishTime?: string;
            /** @description 节点名称 */
            name?: string;
            /** @description 节点ID */
            nodeId?: string;
            /** @description 节点标识符 */
            nodeKey?: string;
            /** @description 节点类型,CONCURRENTS、CONDITIONS、APPROVAL、ROOT、EMPTY、ROOT、CC、TRIGGER、DELAY */
            nodeType?: string;
            /** @description 0-待处理，1-正在处理，4-已完成 */
            result?: string;
            /** @description 顺序 */
            sequenceCounter?: number;
            /** @description 子任务 */
            taskItems?: components["schemas"]["TaskItem"][];
        };
        JsonNode: Record<string, never>;
        JSONObject: {
            key?: components["schemas"]["key"];
        };
        key: {
            /** @description 标段 ID，，作为审核人时需要传入所有的标段Id，以逗号分割。 */
            bidId?: string;
            /** @description 用户昵称 */
            nickName: string;
            /** @description 建管的项目 ID，作为审核人时需要传入所有的项目Id，以逗号分割。 */
            projectId?: string;
            /**
             * @description 租户 ID,默认000000
             * @default 000000
             */
            tenantId: string;
            /** @description 用户 ID */
            userId: string;
        };
        key3: Record<string, never>;
        MapInteger: {
            key?: number;
        };
        MapListUserInfoBo: {
            key?: components["schemas"]["key"][];
        };
        MapObject: {
            key?: components["schemas"]["key3"];
        };
        NotifyType: {
            /** @description 名称 */
            name?: string;
            /** @description 方式 */
            type?: string;
        };
        Operation: {
            /** @description 名称 */
            alisa?: string;
            /** @description 是否展示 */
            show?: boolean;
        };
        OperationPerm: {
            /** @description 同意 */
            agree?: components["schemas"]["Operation"];
            /** @description 评论 */
            comment?: components["schemas"]["Operation"];
            /** @description 委派 */
            delegate?: components["schemas"]["Operation"];
            /** @description 退回 */
            recall?: components["schemas"]["Operation"];
            /** @description 拒绝 */
            refuse?: components["schemas"]["Operation"];
            /** @description 撤销 */
            revoke?: components["schemas"]["Operation"];
            /** @description 转办 */
            transfer?: components["schemas"]["Operation"];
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
        PageDataVoPmWorkbenchItemVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 当前页 */
            current?: number;
            /** @description 消息内容 */
            msg?: string;
            /** @description 列表数据 */
            rows?: components["schemas"]["PmWorkbenchItemVo"][];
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
        PmApproverCandidateVo: {
            deptId?: string;
            deptName?: string;
            nickname?: string;
            userId?: string;
        };
        PmAttachmentVo: {
            fileName?: string;
            fileSize?: string;
            fileSuffix?: string;
            ossId?: string;
            url?: string;
        };
        PmBasemapConfigBo: {
            authToken?: string;
            /** @description 底图类别：矢量、影像、地形 */
            basemapKind?: string;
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
            /** @description 底图类别：矢量、影像、地形 */
            basemapKind?: string;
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
            /** @description 流域名称 */
            basinName?: string;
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
            /** @description 区域 */
            region?: string;
        };
        /** @description 工程导入。这一批不单独做导入。 */
        PmEngineeringImportVo: {
            engineeringName?: string;
            location?: string;
            ownerName?: string;
        };
        /** @description 工程返回。 */
        PmEngineeringVo: {
            /** @description 流域名称 */
            basinName?: string;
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
            /** @description 区域 */
            region?: string;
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
            /** @description 所属项目阶段 */
            projectStageId?: string;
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
        PmMapImportBo: {
            coordSystem?: string;
            geojson?: Record<string, never>[][][];
            imageBounds?: number[];
            imageOssId?: string;
            importType?: string;
            layerId?: string;
            objectType?: string;
            pmProjectId?: string;
            projectStageId?: string;
        };
        PmMapImportVo: {
            layer?: components["schemas"]["PmMapLayerVo"];
            objects?: components["schemas"]["PmMapObjectVo"][];
        };
        PmMapLayerBo: {
            id?: string;
            layerName?: string;
            opacity?: number;
            orderedIds?: number[];
            parentId?: string;
            pmProjectId?: string;
            projectStageId?: string;
            sortNo?: number;
            visible?: string;
            writable?: string;
        };
        PmMapLayerVo: {
            children?: components["schemas"]["PmMapLayerVo"][];
            effectiveVisible?: boolean;
            effectiveWritable?: boolean;
            id?: string;
            imageBounds?: number[];
            imageOssId?: string;
            imageSchematic?: boolean;
            layerName?: string;
            layerPath?: string;
            objectCount?: number;
            opacity?: number;
            parentId?: string;
            pmProjectId?: string;
            projectStageId?: string;
            sortNo?: number;
            visible?: string;
            writable?: string;
        };
        PmMapLinkBo: {
            id?: string;
            module?: string;
            objectId?: string;
            pmProjectId?: string;
            projectStageId?: string;
            sourceId?: string;
            sourceType?: string;
            versionId?: string;
        };
        PmMapLinkNodeVo: {
            attachments?: components["schemas"]["PmAttachmentVo"][];
            children?: components["schemas"]["PmMapLinkNodeVo"][];
            key?: string;
            linkId?: string;
            maintainable?: boolean;
            module?: string;
            name?: string;
            nodeType?: string;
            selectable?: boolean;
            sourceId?: string;
            sourceType?: string;
            status?: string;
            versionId?: string;
            versionNo?: number;
            versions?: components["schemas"]["PmMapLinkVersionVo"][];
        };
        PmMapLinkTreeVo: {
            objectId?: string;
            roots?: components["schemas"]["PmMapLinkNodeVo"][];
        };
        PmMapLinkVersionVo: {
            label?: string;
            ossId?: string;
            versionId?: string;
            versionNo?: number;
        };
        PmMapObjectBo: {
            geometry?: Record<string, never>[][][];
            id?: string;
            layerId?: string;
            objectName?: string;
            objectType?: string;
            pmProjectId?: string;
            projectStageId?: string;
            remark?: string;
            requestId?: string;
        };
        PmMapObjectLink: {
            /** @description 创建者 */
            createBy?: string;
            /** @description 创建部门 */
            createDept?: string;
            /** @description 创建时间 */
            createTime?: string;
            delFlag?: string;
            id?: string;
            module?: string;
            objectId?: string;
            /** @description 请求参数 */
            params?: components["schemas"]["MapObject"];
            pmProjectId?: string;
            projectStageId?: string;
            sourceId?: string;
            sourceType?: string;
            /** @description 更新者 */
            updateBy?: string;
            /** @description 更新时间 */
            updateTime?: string;
            versionId?: string;
        };
        PmMapObjectVo: {
            bounds?: number[];
            createTime?: string;
            editable?: boolean;
            geometry?: Record<string, never>[][][];
            geometryType?: string;
            id?: string;
            layerId?: string;
            layerPath?: string;
            objectCode?: string;
            objectName?: string;
            objectType?: string;
            pmProjectId?: string;
            projectStageId?: string;
            remark?: string;
            sourceType?: string;
            stageName?: string;
            updateTime?: string;
            visible?: boolean;
        };
        PmMapOverviewVo: {
            locatedCount?: number;
            projects?: components["schemas"]["PmMapProjectItemVo"][];
            totalCount?: number;
            unlocatedCount?: number;
        };
        PmMapPermissionVo: {
            canConfigBasemap?: boolean;
            canEditGeometry?: boolean;
            canManageLayer?: boolean;
            canRegisterFieldIssue?: boolean;
            canView?: boolean;
        };
        PmMapProjectDetailVo: {
            project?: components["schemas"]["PmMapProjectItemVo"];
            surveyPoints?: components["schemas"]["PmSurveyRecordVo"][];
        };
        PmMapProjectItemVo: {
            basinName?: string;
            chiefUserId?: string;
            chiefUserName?: string;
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
            region?: string;
            stages?: components["schemas"]["PmProjectStageVo"][];
            status?: string;
            statusName?: string;
        };
        PmMapProjectQueryBo: {
            basinName?: string;
            chiefUserId?: string;
            constructionStage?: string;
            engineeringType?: string;
            keyword?: string;
            projectId?: string;
            projectStageId?: string;
            region?: string;
            /** @description 项目状态，对应审批状态 verifyStatus */
            status?: string;
        };
        PmMapSourceLinkItemVo: {
            linkId?: string;
            object?: components["schemas"]["PmMapObjectVo"];
            versionId?: string;
            versionNo?: number;
        };
        PmMapSourceLinksVo: {
            items?: components["schemas"]["PmMapSourceLinkItemVo"][];
            locateStatus?: string;
            maintainable?: boolean;
            module?: string;
            pmProjectId?: string;
            projectStageId?: string;
            sourceId?: string;
            sourceType?: string;
        };
        PmMapSpaceVo: {
            bounds?: number[];
            layers?: components["schemas"]["PmMapLayerVo"][];
            objects?: components["schemas"]["PmMapObjectVo"][];
            permissions?: components["schemas"]["PmMapPermissionVo"];
            project?: components["schemas"]["PmMapProjectItemVo"];
            stage?: components["schemas"]["PmProjectStageVo"];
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
            /** @description 所属项目阶段 */
            projectStageId?: string;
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
            /** @description 所属项目阶段 */
            projectStageId?: string;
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
            /** @description 所属项目阶段 */
            projectStageId?: string;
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
            /** @description 所属项目阶段 */
            projectStageId?: string;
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
            /** @description 所属项目阶段 */
            projectStageId?: string;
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
            /** @description 立项依据 */
            approvalBasis?: string;
            /** @description 流域名称 */
            basinName?: string;
            /** @description 经营分类 */
            businessCategory?: string;
            /** @description 抄送人，英文逗号分隔 */
            ccUserIds?: string;
            /** @description 项目总工 */
            chiefEngineerUserId?: string;
            /** @description 是否由设总开展项目策划：1 是，0 否 */
            chiefPlanningFlag?: string;
            chiefUserId?: string;
            /** @description 设总/负责人，英文逗号分隔 */
            chiefUserIds?: string;
            /** @description 编制人 */
            compilerUserId?: string;
            constructionNature?: string;
            /** @description 建设阶段别名（V1.2 统一口径，传此字段时与 designStage 等价）。 */
            constructionStage?: string;
            contractAmount?: number;
            contractNo?: string;
            /** @description 自定义负责审批人 */
            customApproverUserId?: string;
            /** @description 顾客名称 */
            customerName?: string;
            /** @description 顾客要求及公司附加要求，富文本 */
            customerRequirement?: string;
            /** @description 生技部副总工程师 */
            deputyChiefEngineerUserId?: string;
            /** @description 建设阶段（兼容原 designStage 字段）。 */
            designStage?: string;
            /** @description 设计阶段，多选 */
            designStages?: string[];
            /** @description 市场部或生技部分管主任兼副设总 */
            directorUserId?: string;
            engineeringGrade?: string;
            engineeringId?: string;
            engineeringScale?: string;
            engineeringSubTypes?: string;
            engineeringType?: string;
            /** @description 是否属于EPC：1 是，0 否 */
            epcFlag?: string;
            /** @description 分管高管 */
            executiveUserId?: string;
            id?: string;
            latitude?: number;
            /** @description 所在地 */
            location?: string;
            longitude?: number;
            /** @description 项目管理目标 */
            managementGoal?: string;
            ossId?: string;
            /** @description 其他事项 */
            otherMatters?: string;
            plannedEndDate?: string;
            plannedStartDate?: string;
            /** @description 前置流程 */
            predecessorProcess?: string;
            /** @description 生产部门分管负责人 */
            productionLeaderUserId?: string;
            /** @description 生产部门专总，英文逗号分隔 */
            productionSpecialistUserIds?: string;
            /** @description 项目类别 */
            projectCategory?: string;
            projectCode?: string;
            projectName?: string;
            /** @description 记录编号 */
            recordNo?: string;
            /** @description 区域 */
            region?: string;
            /** @description 资源分工 */
            resourceDivision?: string;
            /** @description 安全要求 */
            safetyRequirement?: string;
            /** @description 任务下达时间 */
            taskIssueDate?: string;
            /** @description 技术要求 */
            technicalRequirement?: string;
            /** @description 时间要求 */
            timeRequirement?: string;
            /** @description 工作内容 */
            workContent?: string;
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
        PmProjectStageBo: {
            extentGeojson?: Record<string, never>[][][];
            id?: string;
            pmProjectId?: string;
            sortNo?: number;
            stageName?: string;
        };
        PmProjectStageVo: {
            extentGeojson?: Record<string, never>[][][];
            id?: string;
            pmProjectId?: string;
            sortNo?: number;
            stageName?: string;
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
            approval?: boolean;
            /** @description 立项依据 */
            approvalBasis?: string;
            /** @description 流域名称 */
            basinName?: string;
            /** @description 经营分类 */
            businessCategory?: string;
            /** @description 抄送人，英文逗号分隔 */
            ccUserIds?: string;
            ccUserNames?: string;
            /** @description 项目总工 */
            chiefEngineerUserId?: string;
            chiefEngineerUserName?: string;
            /** @description 是否由设总开展项目策划：1 是，0 否 */
            chiefPlanningFlag?: string;
            chiefUserId?: string;
            /** @description 设总/负责人，英文逗号分隔 */
            chiefUserIds?: string;
            chiefUserName?: string;
            chiefUserNames?: string;
            /** @description 编制人 */
            compilerUserId?: string;
            compilerUserName?: string;
            constructionNature?: string;
            constructionStage?: string;
            contractAmount?: string;
            contractNo?: string;
            createBy?: string;
            createDept?: string;
            createTime?: string;
            /** @description 自定义负责审批人 */
            customApproverUserId?: string;
            customApproverUserName?: string;
            /** @description 顾客名称 */
            customerName?: string;
            /** @description 顾客要求及公司附加要求，富文本 */
            customerRequirement?: string;
            /** @description 生技部副总工程师 */
            deputyChiefEngineerUserId?: string;
            deputyChiefEngineerUserName?: string;
            designStage?: string;
            /** @description 设计阶段名称列表 */
            designStages?: string[];
            /** @description 市场部或生技部分管主任兼副设总 */
            directorUserId?: string;
            directorUserName?: string;
            engineeringCode?: string;
            engineeringGrade?: string;
            engineeringId?: string;
            engineeringName?: string;
            engineeringScale?: string;
            engineeringSubTypes?: string;
            engineeringType?: string;
            engineeringTypeName?: string;
            /** @description 是否属于EPC：1 是，0 否 */
            epcFlag?: string;
            /** @description 分管高管 */
            executiveUserId?: string;
            executiveUserName?: string;
            historyProcessInstanceId?: string;
            id?: string;
            latitude?: number;
            location?: string;
            longitude?: number;
            /** @description 项目管理目标 */
            managementGoal?: string;
            ossId?: string;
            /** @description 其他事项 */
            otherMatters?: string;
            ownerName?: string;
            plannedEndDate?: string;
            plannedStartDate?: string;
            /** @description 前置流程 */
            predecessorProcess?: string;
            processDefinitionId?: string;
            processInstanceId?: string;
            /** @description 生产部门分管负责人 */
            productionLeaderUserId?: string;
            productionLeaderUserName?: string;
            /** @description 生产部门专总，英文逗号分隔 */
            productionSpecialistUserIds?: string;
            productionSpecialistUserNames?: string;
            /** @description 项目类别 */
            projectCategory?: string;
            projectCode?: string;
            projectName?: string;
            /** @description 记录编号 */
            recordNo?: string;
            /** @description 区域 */
            region?: string;
            /** @description 资源分工 */
            resourceDivision?: string;
            /** @description 安全要求 */
            safetyRequirement?: string;
            /** @description 项目阶段 */
            stages?: components["schemas"]["PmProjectStageVo"][];
            /** @description 任务下达时间 */
            taskIssueDate?: string;
            /** @description 技术要求 */
            technicalRequirement?: string;
            /** @description 时间要求 */
            timeRequirement?: string;
            updateBy?: string;
            updateTime?: string;
            verifyStatus?: string;
            verifyStatusName?: string;
            /** @description 工作内容 */
            workContent?: string;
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
            /** @description 所属项目阶段 */
            projectStageId?: string;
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
            /** @description 所属项目阶段 */
            projectStageId?: string;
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
            /** @description 所属项目阶段 */
            projectStageId?: string;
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
            /** @description 所属项目阶段 */
            projectStageId?: string;
            receiveDate?: string;
            remark?: string;
            sourceDocNo?: string;
            sourceOrg?: string;
            /** @description 可选的空间关联，fileIndex 指定绑定 files 中的第几个文件，默认 0 */
            spatialLink?: components["schemas"]["PmSpatialLinkBo"];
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
            /** @description 所属项目阶段 */
            projectStageId?: string;
            receiveDate?: string;
            remark?: string;
            sourceDocNo?: string;
            sourceOrg?: string;
            updateBy?: string;
            updateTime?: string;
        };
        PmSpatialLinkBo: {
            fileIndex?: number;
            newObject?: components["schemas"]["PmMapObjectBo"];
            objectIds?: number[];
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
        PmWorkbenchItemVo: {
            /** @description 当前用户在事项中的办理角色/动作提示。 */
            actionRole?: string;
            /** @description 事项归类：TODO（待办）、DONE（已办）。 */
            category?: string;
            constructionStage?: string;
            /** @description 期限状态：OVERDUE（已逾期）、DUE_SOON（未来 N 天到期）、NORMAL（正常）、NONE（无期限）。 */
            deadlineStatus?: string;
            detailSummary?: string;
            /** @description 明确办理期限（计划完成日期 / 会议结束日期）。 */
            dueDate?: string;
            /** @description 精确结束时间（会议类含时分）。 */
            endTime?: string;
            /** @description 当前处理状态。 */
            handleStatus?: string;
            /** @description 事项类型：设计校审、踏勘、跨专业交接、成果交付、时间调整、会议。 */
            itemType?: string;
            location?: string;
            /** @description 已逾期天数（仅逾期时大于 0，否则 0）。 */
            overdueDays?: string;
            pmProjectId?: string;
            /** @description 优先级：普通、紧急。 */
            priority?: string;
            projectCode?: string;
            projectName?: string;
            /** @description 距离办理期限的剩余天数（已逾期为负数，当天到期为 0，无期限为 null）。 */
            remainingDays?: string;
            sourceId?: string;
            /** @description 来源模块：DESIGN_TASK、SURVEY、EXCHANGE、DELIVERABLE、TIME_ADJUSTMENT、MEETING。 */
            sourceModule?: string;
            /** @description 计划开始日期 / 会议开始日期。 */
            startDate?: string;
            /** @description 精确开始时间（会议类含时分）。 */
            startTime?: string;
            title?: string;
            updateTime?: string;
        };
        PmWorkbenchQueryBo: {
            /** @description 事项归类：TODO（待办）、DONE（已办）、ALL（全部）。/workbench/items 默认 TODO。 */
            category?: string;
            /** @description 期限状态筛选：OVERDUE（已逾期）、DUE_SOON（未来 N 天到期）、NORMAL（正常）、NONE（无期限）。 */
            deadlineStatus?: string;
            /** @description 未来到期统计窗口天数，默认 7（范围 1~365）。 */
            dueSoonDays?: number;
            /** @description 处理状态筛选。 */
            handleStatus?: string;
            /** @description 事项类型筛选：设计校审（兼容 校审）、踏勘、跨专业交接、成果交付、时间调整、会议。 */
            itemType?: string;
            /** @description 关键字搜索（匹配事项标题、项目名称、项目编码、详情说明）。 */
            keyword?: string;
            /** @description 分页页码（分页接口使用，默认 1）。 */
            pageNum?: number;
            /** @description 分页页大小（分页接口使用，默认 20，范围 1~100）。 */
            pageSize?: number;
            /** @description 所属项目 ID 筛选（为空表示全部项目）。 */
            pmProjectId?: string;
            /** @description 优先级筛选：普通、紧急。 */
            priority?: string;
        };
        PmWorkbenchSummaryVo: {
            /** @description 我的已办总数。 */
            doneCount?: number;
            /** @description 未来 N 天到期事项数（待办中今天起 N 天内到期，默认 7 天）。 */
            dueSoonCount?: number;
            /** @description 未来到期统计窗口天数（默认 7）。 */
            dueSoonDays?: number;
            /** @description 已逾期事项数（待办中办理期限早于今天）。 */
            overdueCount?: number;
            /** @description 涉及的项目阶段组数（按 pmProjectId + constructionStage 去重）。 */
            projectStageGroupCount?: number;
            /** @description 我的待办总数。 */
            todoCount?: number;
            /** @description 待办事项涉及的项目阶段组数（按 pmProjectId + constructionStage 去重）。 */
            todoProjectStageGroupCount?: number;
            /** @description 待办事项按事项类型分布统计。 */
            todoTypeCounts?: components["schemas"]["MapInteger"];
        };
        PmWorkflowCallbackBo: {
            /** @description 业务主键 ID（pm_project.id，流程触发器可绑定流程变量 businessId）。 */
            businessId?: string;
            /** @description 流程运行实例 ID（流程触发器可绑定内置占位符 instanceId）。 */
            processInstanceId?: string;
            /** @description 触发器期望同步的目标状态（可选，如 4 表示已结束；服务端优先反查流程引擎权威状态）。 */
            targetStatus?: string;
        };
        PmWorkflowInstanceBo: {
            /** @description 项目主键 ID（pm_project.id）。 */
            id?: string;
            /** @description 流程实例 ID。 */
            processInstanceId?: string;
        };
        /** @description 通用查询条件DTO */
        QueryBo: {
            /** @description 通用查询参数 */
            conditions?: components["schemas"]["ConditionBo"][];
        };
        RInstanceDetailVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["InstanceDetailVo"];
            /** @description 消息内容 */
            msg?: string;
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
        RListPmApproverCandidateVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmApproverCandidateVo"][];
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
        RListPmMapLayerVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmMapLayerVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        RListPmMapObjectVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmMapObjectVo"][];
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
        RListPmProjectStageVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmProjectStageVo"][];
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
        RListPmWorkbenchItemVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmWorkbenchItemVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        RListString: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: string[];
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
        RPmMapImportVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmMapImportVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        RPmMapLayerVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmMapLayerVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        RPmMapLinkNodeVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmMapLinkNodeVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        RPmMapLinkTreeVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmMapLinkTreeVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        RPmMapObjectLink: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmMapObjectLink"];
            /** @description 消息内容 */
            msg?: string;
        };
        RPmMapObjectVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmMapObjectVo"];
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
        RPmMapSourceLinksVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmMapSourceLinksVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        RPmMapSpaceVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmMapSpaceVo"];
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
        RPmProjectStageVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmProjectStageVo"];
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
        RPmSurveyNotifyLogVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmSurveyNotifyLogVo"];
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
        RPmWorkbenchSummaryVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["PmWorkbenchSummaryVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RStartProcessInstanceVo: {
            /** @description 消息状态码 */
            code?: number;
            /** @description 数据对象 */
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
            /** @description 业务BO（低代码业务模块的新增/修改入参） */
            bo: components["schemas"]["PmProjectBo"];
            /** @description 流程表单数据 */
            formData: components["schemas"]["JSONObject"];
            /** @description 流程自选审核人 Map<节点标识, 审核人列表> */
            processUsers?: components["schemas"]["MapListUserInfoBo"];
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
        TaskItem: {
            /** @description 任务经办人用户ID */
            assignee?: string;
            /** @description 评论信息 */
            comments?: components["schemas"]["CommentBo"][];
            /** @description 完成时间 */
            finishTime?: string;
            /** @description 0-待处理，1-正在处理，2-撤销，3-拒绝，4-已完成 */
            result?: string;
            /** @description 开始 */
            startTime?: string;
            /** @description 任务ID */
            taskId?: string;
            /** @description 经办人用户信息 */
            user?: components["schemas"]["WorkflowUserInfoVO"];
        };
        TemplateNotify: {
            /** @description 通知方式 */
            notifyTypes?: components["schemas"]["NotifyType"][];
            /** @description 通知标题 */
            title?: string;
        };
        UserInfo: {
            /** @description 头像地址 */
            avatar?: string;
            /** @description 用户所在标段 */
            bidIds?: string[];
            /** @description 部门ID */
            deptId?: string;
            /** @description 部门名称 */
            deptName?: string;
            /** @description 名字 */
            nickName?: string;
            /** @description 用户所在建管的项目集合 */
            projectIds?: string[];
            /** @description 是否已选择 */
            selected?: boolean;
            /** @description 性别 */
            sex?: string;
            /** @description 租户id */
            tenantId?: string;
            /** @description 类型,user表示用户，dept表示部门 */
            type?: string;
            /** @description id */
            userId?: string;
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
        WorkflowUserInfoVO: {
            /** @description 头像 */
            avatar?: string;
            /** @description 名字 */
            nickName?: string;
            /** @description id */
            userId?: string;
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
