/* eslint-disable */
/**
 * Auto-generated from contracts/openapi/legacy/enterprise-system-readonly.json by @swhi/api-client.
 * Do not edit manually. Run "pnpm api:types:generate" to regenerate.
 */
export interface paths {
    "/api/v1/ext/system/dept/{deptId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 根据部门编号获取详细信息
         * @description 根据部门编号获取详细信息
         */
        get: operations["getInfo_10"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/system/dept/getDeptAndUserTree": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 获取部门用户树
         * @description 获取部门用户树
         */
        get: operations["getDeptAndUserTree"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/system/dept/getDeptUserSelectTree": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 将部门表和用户表合并成一棵树形结构返回给前端
         * @description 将部门表和用户表合并成一棵树形结构返回给前端
         */
        get: operations["getDeptUserSelectTree"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/system/dept/getDeptUserSelectTreeByLonginUserInfoDept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 通过当前登录者用户信息中的部门ID，将部门表和用户表合并成一棵树形结构返回给前端
         * @description 通过当前登录者用户信息中的部门ID，将部门表和用户表合并成一棵树形结构返回给前端
         */
        get: operations["getDeptUserSelectTreeByLonginUserInfoDept"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/system/dept/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 获取部门列表
         * @description 获取部门列表
         */
        get: operations["list_13"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/system/dept/list/exclude/{deptId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 查询部门列表（排除节点）
         * @description 查询部门列表（排除节点）
         */
        get: operations["excludeChild"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/system/dict/data/{dictCode}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 查询字典数据详细
         * @description 查询字典数据详细
         */
        get: operations["getInfo_9"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/system/dict/data/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 查询字典数据列表
         * @description 查询字典数据列表
         */
        get: operations["list_12"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/system/dict/data/type/{dictType}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 根据字典类型查询字典数据信息
         * @description 根据字典类型查询字典数据信息
         */
        get: operations["dictType"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/system/dict/type/{dictId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 查询字典类型详细
         * @description 查询字典类型详细
         */
        get: operations["getInfo_8"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/system/dict/type/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 查询字典类型列表
         * @description 查询字典类型列表
         */
        get: operations["list_11"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/system/dict/type/optionselect": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 获取字典选择框列表
         * @description 获取字典选择框列表
         */
        get: operations["optionselect_2"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/system/user/{userId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 根据用户编号获取详细信息
         * @description 根据用户编号获取详细信息
         */
        get: operations["getInfo_1"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/system/user/authRole/{userId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 根据用户编号获取授权角色
         * @description 根据用户编号获取授权角色
         */
        get: operations["authRole"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/system/user/deptTree": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 获取部门树列表
         * @description 获取部门树列表
         */
        get: operations["deptTree"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/system/user/deptTree/{appId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 获取部门树列表-开放接口
         * @description 获取部门树列表-开放接口
         */
        get: operations["deptTree_1"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/system/user/getInfo": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 获取用户信息
         * @description 获取用户信息
         */
        get: operations["getInfo"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/system/user/getLoginInfo": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 根据用户id 组件用户登陆信息对象
         * @description 根据用户id 组件用户登陆信息对象
         */
        get: operations["getLoginInfo"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/system/user/getUserListByDeptId": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 获取某部门所有用户的信息（不包含子公司、子部门）
         * @description 获取某部门所有用户的信息（不包含子公司、子部门）
         */
        get: operations["getUserListByDeptId"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/system/user/isUserNameExist": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 查询特定userName是否已存在
         *      存在返回1，不存在返回0
         * @description 查询特定userName是否已存在
         *      存在返回1，不存在返回0
         */
        get: operations["isUserNameExist"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/system/user/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 获取用户列表
         * @description 获取用户列表
         */
        get: operations["list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/system/user/list/dept/{deptId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 获取部门下的所有用户信息
         * @description 获取部门下的所有用户信息
         */
        get: operations["listByDept"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ext/system/user/profile": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 个人信息 此处获取所有的信息,不区分应用
         * @description 个人信息 此处获取所有的信息,不区分应用
         */
        get: operations["profile"];
        put?: never;
        post?: never;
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
        DeptUserTreeSelectVo: {
            deptId?: string;
            deptName?: string;
            email?: string;
            id?: string;
            name?: string;
            nickName?: string;
            /** Format: int32 */
            orderNum?: number;
            parentId?: string;
            phone?: string;
            type?: string;
            unit?: string;
            userName?: string;
        };
        /** @description 用户信息 */
        LoginUser: {
            /** @description 部门名称缩写，简称 */
            abbreviate?: string;
            /** @description 当前系统全量角色对象 */
            all?: components["schemas"]["RoleDTO"][];
            /** @description 应用分组 */
            appGroup?: string;
            /** @description 所属应用id */
            appId?: string;
            /** @description 应用名称 */
            appName?: string;
            /** @description 浏览器类型 */
            browser?: string;
            /** @description 公司ID */
            companyId?: string;
            /** @description 部门ID */
            deptId?: string;
            /** @description 部门名 */
            deptName?: string;
            /** @description 设备类型 */
            deviceType?: string;
            /** @description 过期时间 */
            expireTime?: string;
            /** @description 登录IP地址 */
            ipaddr?: string;
            /** @description 登录地点 */
            loginLocation?: string;
            /** @description 登录时间 */
            loginTime?: string;
            /** @description 菜单权限 */
            menuPermission?: string[];
            /** @description 用户昵称 */
            nickname?: string;
            /** @description 操作系统 */
            os?: string;
            /** @description 密码 */
            password?: string;
            /** @description 手机号码 */
            phonenumber?: string;
            /** @description 岗位名称 多个以逗号分割 */
            postNames?: string;
            /** @description 数据权限 当前角色ID */
            roleId?: string;
            /** @description 角色权限 */
            rolePermission?: string[];
            /** @description 当前系统有效角色对象 */
            roles?: components["schemas"]["RoleDTO"][];
            /** @description 会话扩展参数 */
            sessionExtendStr?: string;
            /** @description 会话uuid */
            sessionUUID?: string;
            /** @description 帐号状态（0正常 1停用） */
            status?: string;
            /** @description 租户ID */
            tenantId?: string;
            /** @description 用户唯一标识 */
            token?: string;
            /**
             * Format: int32
             * @description 部门类型(非必填)：0：业主， 1:施工，2:勘察设计，3:监理服务，4:其他，5:材料和设备采购，6:EPC, 7:勘察，8：设计，9：材料采购，10：设备采购
             */
            type?: number;
            /** @description 用户ID */
            userId?: string;
            /** @description 用户名 */
            username?: string;
            /** @description 用户类型 */
            userType?: string;
        };
        /** @description 表格分页数据对象 */
        PageDataVoSysDeptVo: {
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
            rows?: components["schemas"]["SysDeptVo"][];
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
        PageDataVoSysDictDataVo: {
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
            rows?: components["schemas"]["SysDictDataVo"][];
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
        PageDataVoSysDictTypeVo: {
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
            rows?: components["schemas"]["SysDictTypeVo"][];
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
        PageDataVoSysUserVo: {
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
            rows?: components["schemas"]["SysUserVo"][];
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
        /** @description 用户个人信息 */
        ProfileVo: {
            /** @description 用户所属岗位组 */
            postGroup?: string;
            /** @description 用户所属角色组 */
            roleGroup?: string;
            user?: components["schemas"]["SysUserVo"];
        };
        /** @description 响应信息主体 */
        RInteger: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /**
             * Format: int32
             * @description 数据对象
             */
            data?: number;
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListDeptUserTreeSelectVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["DeptUserTreeSelectVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListSysDeptAndUserVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["SysDeptAndUserVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListSysDeptVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["SysDeptVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListSysDictDataVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["SysDictDataVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListSysDictTypeVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["SysDictTypeVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListSysUserVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["SysUserVo"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RListTreeString: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            /** @description 数据对象 */
            data?: components["schemas"]["TreeString"][];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RLoginUser: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            data?: components["schemas"]["LoginUser"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 角色 */
        RoleDTO: {
            /** @description 数据权限判定字段(当数据范围为6时启用) */
            dataFieldName?: string;
            /** @description 数据范围（1：所有数据权限；2：自定义部门数据权限；3：本部门数据权限；4：本部门及以下数据权限；5：仅本人数据权限；6：自定义字段权限） */
            dataScope?: string;
            /** @description 数据权限值/指定方法名  (当dataValueType为1时为默认值, 为2是为方法名)   (当数据范围为6时启用) */
            dataValue?: string;
            /** @description 数据权限 值获取方式(当数据范围为6时启用) 1: 默认值 , 2: 方法调用 */
            dataValueType?: string;
            /** @description 角色类型 */
            deptType?: string;
            /** @description 临时角色有效时长 单位秒 */
            effectiveTime?: string;
            /** @description 角色ID */
            roleId?: string;
            /** @description 角色权限 */
            roleKey?: string;
            /** @description 角色名称 */
            roleName?: string;
            /** @description 角色类型 1：永久角色,2：临时角色 */
            roleType?: string;
            /** @description 是否专项角色 0 否 1 是 */
            specialStatus?: string;
            /** @description 数据权限操作符(当数据范围为6时启用) */
            symbol?: string;
        };
        /** @description 响应信息主体 */
        RProfileVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            data?: components["schemas"]["ProfileVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RSysDeptVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            data?: components["schemas"]["SysDeptVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RSysDictDataVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            data?: components["schemas"]["SysDictDataVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RSysDictTypeVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            data?: components["schemas"]["SysDictTypeVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RSysUserInfoVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            data?: components["schemas"]["SysUserInfoVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 响应信息主体 */
        RUserInfoVo: {
            /**
             * Format: int32
             * @description 消息状态码
             */
            code?: number;
            data?: components["schemas"]["UserInfoVo"];
            /** @description 消息内容 */
            msg?: string;
        };
        /** @description 应用信息表(SysApplication)表实体类 */
        SysApplicationVo: {
            /**
             * Format: int32
             * @description token超时时间 单位:秒，默认1天'
             */
            accessTokenValidity?: number;
            /** @description 应用图标地址 */
            appIcon?: string;
            /** @description 应用图标url */
            appIconUrl?: string;
            /** @description 应用id */
            appId?: string;
            /** @description app所属目录：1:应用支撑,2:行政事务,3:水资源管理,4:工程标准化5:默认分类' */
            appMenu?: string;
            /** @description 应用名称 */
            appName?: string;
            /** @description app类型 1:内部系统, 2:外部系统 */
            appType?: string;
            /**
             * Format: date-time
             * @description 创建时间
             */
            createTime?: string;
            /** @description 删除标志（0代表存在 2代表删除） */
            delFlag?: string;
            /** @description 设备类型 */
            deviceType?: string;
            /** @description 授权类型 */
            grantType?: string;
            /** @description 授权类型 */
            grantTypeList?: string[];
            /** @description 当前应用是否已被登陆用户收藏 */
            isCollect?: boolean;
            /**
             * Format: int32
             * @description app端应用是否需要定位功能 0(默认): 不需要, 1：需要
             */
            isLocation?: number;
            menuList?: components["schemas"]["SysMenuVo"][];
            /**
             * Format: int32
             * @description 排序
             */
            orderNum?: number;
            postList?: components["schemas"]["SysPostVo"][];
            /** @description 重定向地址 */
            redirectUri?: string;
            /**
             * Format: int32
             * @description 刷新token超时时间 单位:秒，默认7天
             */
            refreshTokenValidity?: number;
            /** @description 备注 */
            remark?: string;
            /** @description 对应的统一信息，如角色，菜单，岗位之一 */
            roleList?: components["schemas"]["SysRoleVo"][];
            /** @description 权限范围 默认all */
            scope?: string;
            /** @description 备选appId用于前端获取公共token */
            spareAppId?: string;
            /** @description 状态（0正常 1停用） */
            status?: string;
        };
        /** @description 部门视图对象 sys_dept */
        SysDeptAndUserVo: {
            /** @description 部门名称缩写，简称 */
            abbreviate?: string;
            /** @description 公司/部门代号编码 */
            deptCode?: string;
            /** @description 部门id */
            deptId?: string;
            /** @description 部门名称 */
            deptName?: string;
            /** @description 父部门id */
            parentId?: string;
            /** @description 当前部门挂载的用户 */
            userVos?: components["schemas"]["SysUserTreeVo"][];
        };
        /** @description 部门业务对象 sys_dept */
        SysDeptBo: {
            /** @description 部门名称缩写，简称 */
            abbreviate?: string;
            /** @description 创建者 */
            createBy?: string;
            /** @description 创建部门 */
            createDept?: string;
            /**
             * Format: date-time
             * @description 创建时间
             */
            createTime?: string;
            /** @description 公司/部门代号编码 */
            deptCode?: string;
            /** @description 部门id */
            deptId?: string;
            /** @description 部门名称 */
            deptName: string;
            /** @description 部门角色 */
            deptRoles?: string[];
            /** @description 邮箱 */
            email?: string;
            /** @description 负责人 */
            leader?: string;
            /**
             * Format: int32
             * @description 性质类型(必填):1公司2部门
             */
            natureType?: number;
            /**
             * Format: int32
             * @description 显示顺序
             */
            orderNum: number;
            /** @description 请求参数 */
            params?: {
                [key: string]: Record<string, never>;
            };
            /** @description 父部门ID */
            parentId?: string;
            /** @description 联系电话 */
            phone?: string;
            /** @description 部门状态（0正常 1停用） */
            status?: string;
            /**
             * Format: int32
             * @description 部门类型(非必填)：0：业主， 1:施工，2:勘察设计，3:监理服务，4:其他，5:材料和设备采购，6:EPC, 7:勘察，8：设计，9：材料采购，10：设备采购
             */
            type?: number;
            /** @description 更新者 */
            updateBy?: string;
            /**
             * Format: date-time
             * @description 更新时间
             */
            updateTime?: string;
            /** @description 单位id */
            winDeptId?: string;
        };
        /** @description 部门视图对象 sys_dept */
        SysDeptVo: {
            /** @description 部门名称缩写，简称 */
            abbreviate?: string;
            /** @description 祖级列表 */
            ancestors?: string;
            /** @description 子级 */
            children?: components["schemas"]["SysDeptVo"][];
            /**
             * Format: date-time
             * @description 创建时间
             */
            createTime?: string;
            /** @description 公司/部门代号编码 */
            deptCode?: string;
            /** @description 部门id */
            deptId?: string;
            /** @description 部门名称 */
            deptName?: string;
            /** @description 邮箱 */
            email?: string;
            /** @description 负责人ID */
            leader?: string;
            /** @description 负责人 */
            leaderName?: string;
            /**
             * Format: int32
             * @description 性质类型(必填):1公司2部门
             */
            natureType?: number;
            /**
             * Format: int32
             * @description 显示顺序
             */
            orderNum?: number;
            /** @description 父部门id */
            parentId?: string;
            /** @description 父部门名称（废弃字段，不要使用） */
            parentName?: string;
            /** @description 联系电话 */
            phone?: string;
            /** @description 部门状态（0正常 1停用） */
            status?: string;
            /**
             * Format: int32
             * @description 部门类型(非必填)：0：业主， 1:施工，2:勘察设计，3:监理服务，4:其他，5:材料和设备采购，6:EPC, 7:勘察，8：设计，9：材料采购，10：设备采购
             */
            type?: number;
        };
        /** @description 字典数据业务对象 sys_dict_data */
        SysDictDataBo: {
            /** @description 创建者 */
            createBy?: string;
            /** @description 创建部门 */
            createDept?: string;
            /**
             * Format: date-time
             * @description 创建时间
             */
            createTime?: string;
            /** @description 样式属性（其他样式扩展） */
            cssClass?: string;
            /** @description 字典编码 */
            dictCode?: string;
            /** @description 字典标签 */
            dictLabel: string;
            /**
             * Format: int32
             * @description 字典排序
             */
            dictSort?: number;
            /** @description 字典类型 */
            dictType: string;
            /** @description 字典键值 */
            dictValue: string;
            /** @description 是否默认（Y是 N否） */
            isDefault?: string;
            /** @description 表格回显样式 */
            listClass?: string;
            /** @description 请求参数 */
            params?: {
                [key: string]: Record<string, never>;
            };
            /** @description 备注 */
            remark?: string;
            /** @description 更新者 */
            updateBy?: string;
            /**
             * Format: date-time
             * @description 更新时间
             */
            updateTime?: string;
        };
        /** @description 字典数据视图对象 sys_dict_data */
        SysDictDataVo: {
            /**
             * Format: date-time
             * @description 创建时间
             */
            createTime?: string;
            /** @description 样式属性（其他样式扩展） */
            cssClass?: string;
            /** @description 字典编码 */
            dictCode?: string;
            /** @description 字典标签 */
            dictLabel?: string;
            /**
             * Format: int32
             * @description 字典排序
             */
            dictSort?: number;
            /** @description 字典类型 */
            dictType?: string;
            /** @description 字典键值 */
            dictValue?: string;
            /** @description 是否默认（Y是 N否） */
            isDefault?: string;
            /** @description 表格回显样式 */
            listClass?: string;
            /** @description 备注 */
            remark?: string;
        };
        /** @description 字典类型业务对象 sys_dict_type */
        SysDictTypeBo: {
            /** @description 创建者 */
            createBy?: string;
            /** @description 创建部门 */
            createDept?: string;
            /**
             * Format: date-time
             * @description 创建时间
             */
            createTime?: string;
            /** @description 字典主键 */
            dictId?: string;
            /** @description 字典名称 */
            dictName: string;
            /** @description 字典类型 */
            dictType: string;
            /** @description 请求参数 */
            params?: {
                [key: string]: Record<string, never>;
            };
            /** @description 备注 */
            remark?: string;
            /** @description 更新者 */
            updateBy?: string;
            /**
             * Format: date-time
             * @description 更新时间
             */
            updateTime?: string;
        };
        /** @description 字典类型视图对象 sys_dict_type */
        SysDictTypeVo: {
            /**
             * Format: date-time
             * @description 创建时间
             */
            createTime?: string;
            /** @description 字典主键 */
            dictId?: string;
            /** @description 字典名称 */
            dictName?: string;
            /** @description 字典类型 */
            dictType?: string;
            /** @description 备注 */
            remark?: string;
        };
        /** @description 菜单权限视图对象 sys_menu */
        SysMenuVo: {
            /** @description 所属应用id */
            appId?: string;
            /**
             * Format: int32
             * @description 应用类型：0=全部，1=Web端，2=App端
             */
            appType?: number;
            /** @description 是否已勾选 true:勾选 false:未勾选 */
            checkStatus?: boolean;
            /** @description 组件路径 */
            component?: string;
            /** @description 创建部门 */
            createDept?: string;
            /**
             * Format: date-time
             * @description 创建时间
             */
            createTime?: string;
            /** @description 菜单图标 */
            icon?: string;
            /** @description 是否缓存（0缓存 1不缓存） */
            isCache?: string;
            /** @description 是否为外链（0是 1否） */
            isFrame?: string;
            /** @description 菜单ID */
            menuId?: string;
            /** @description 菜单名称 */
            menuName?: string;
            /** @description 菜单类型（M目录 C菜单 F按钮） */
            menuType?: string;
            /**
             * Format: int32
             * @description 显示顺序
             */
            orderNum?: number;
            /** @description 父菜单ID */
            parentId?: string;
            /** @description 路由地址 */
            path?: string;
            /** @description 权限标识 */
            perms?: string;
            /** @description 路由参数 */
            queryParam?: string;
            /** @description 备注 */
            remark?: string;
            /** @description 菜单状态（0正常 1停用） */
            status?: string;
            /** @description 流程模板id */
            templateId?: string;
            /** @description 类型 0：业主， 1:施工，2:勘察设计，3:监理服务，4:其他，5:材料和设备采购，6:EPC, 7:勘察，8：设计，9：材料采购，10：设备采购 */
            type?: string;
            /** @description 显示状态（0显示 1隐藏） */
            visible?: string;
        };
        /** @description 岗位信息视图对象 sys_post */
        SysPostVo: {
            /** @description 所属应用id */
            appId?: string;
            /**
             * Format: date-time
             * @description 创建时间
             */
            createTime?: string;
            /** @description 所属部门ID */
            deptId?: string;
            /** @description 部门名称 */
            deptName?: string;
            /** @description 岗位编码 */
            postCode?: string;
            /** @description 岗位ID */
            postId?: string;
            /** @description 岗位名称 */
            postName?: string;
            /**
             * Format: int32
             * @description 显示顺序
             */
            postSort?: number;
            /** @description 备注 */
            remark?: string;
            /** @description 状态（0正常 1停用） */
            status?: string;
        };
        /** @description 角色信息视图对象 sys_role */
        SysRoleVo: {
            /** @description 所属应用id */
            appId?: string;
            /** @description 所属应用名称 */
            appName?: string;
            /**
             * Format: date-time
             * @description 创建时间
             */
            createTime?: string;
            /** @description 数据权限判定字段(当数据范围为6时启用) */
            dataFieldName?: string;
            /** @description 数据范围（1：所有数据权限；2：自定义部门数据权限；3：本部门数据权限；4：本部门及以下数据权限；5：仅本人数据权限；6：自定义字段权限） */
            dataScope?: string;
            /** @description 数据权限值/指定方法名  (当dataValueType为1时为默认值, 为2是为方法名)   (当数据范围为6时启用) */
            dataValue?: string;
            /** @description 数据权限 值获取方式(当数据范围为6时启用) 1: 默认值 , 2: 方法调用 */
            dataValueType?: string;
            /** @description 部门树选择项是否关联显示 */
            deptCheckStrictly?: boolean;
            /** @description 角色类型 */
            deptType?: string;
            /** @description 临时角色有效时长 单位秒 */
            effectiveTime?: string;
            /** @description 用户是否存在此角色标识 默认不存在 */
            flag?: boolean;
            /** @description 菜单树选择项是否关联显示 */
            menuCheckStrictly?: boolean;
            /** @description 备注 */
            remark?: string;
            /** @description 角色ID */
            roleId?: string;
            /** @description 角色权限字符串 */
            roleKey?: string;
            /** @description 角色名称 */
            roleName?: string;
            /**
             * Format: int32
             * @description 显示顺序
             */
            roleSort?: number;
            /** @description 角色类型 1：永久角色,2：临时角色 */
            roleType?: string;
            /** @description 是否专项角色 0 否 1 是 */
            specialStatus?: string;
            /** @description 角色状态（0正常 1停用） */
            status?: string;
            superAdmin?: boolean;
            /** @description 数据权限操作符(当数据范围为6时启用) */
            symbol?: string;
        };
        /** @description 用户信息业务对象 sys_user */
        SysUserBo: {
            /** @description 所属应用id */
            appId?: string;
            /**
             * Format: int32
             * @description 是否为未审核数据 0:不是，1：未审核数据
             */
            auditStatus?: number;
            /** @description 标段 id */
            bidIds?: string[];
            /** @description 创建者 */
            createBy?: string;
            /** @description 创建部门 */
            createDept?: string;
            /**
             * Format: date-time
             * @description 创建时间
             */
            createTime?: string;
            /** @description 部门ID */
            deptId?: string;
            /** @description 用户邮箱 */
            email?: string;
            /** @description 身份证号码 */
            idCard?: string;
            /** @description 用户昵称 */
            nickName: string;
            /** @description 请求参数 */
            params?: {
                [key: string]: Record<string, never>;
            };
            /** @description 密码 */
            password?: string;
            /** @description 手机号码 */
            phonenumber: string;
            /** @description 岗位组 */
            postIds?: string[];
            /** @description 项目id */
            projectSummaryId?: string;
            /** @description 备注 */
            remark?: string;
            /** @description 用户角色与标段配对信息 */
            roleBidList?: components["schemas"]["UserRoleBidBo"][];
            /** @description 数据权限 当前角色ID */
            roleId?: string;
            /** @description 角色组 */
            roleIds?: string[];
            /** @description 角色标识 */
            roleKeys?: string[];
            /** @description 用户性别（0男 1女 2未知） */
            sex?: string;
            /** @description 来源描述 */
            sourceRemark?: string;
            /** @description 帐号状态（0正常 1停用） */
            status?: string;
            superAdmin?: boolean;
            /**
             * Format: int32
             * @description 部门类型(非必填)：0：业主， 1:施工，2:勘察设计，3:监理服务，4:其他，5:材料和设备采购，6:EPC, 7:勘察，8：设计，9：材料采购，10：设备采购
             */
            type?: number;
            /** @description 更新者 */
            updateBy?: string;
            /**
             * Format: date-time
             * @description 更新时间
             */
            updateTime?: string;
            /** @description 用户ID */
            userId?: string;
            /** @description 用户账号 */
            userName: string;
            /** @description 用户类型（sys_user系统用户） */
            userType?: string;
        };
        /** @description 用户信息 */
        SysUserInfoVo: {
            /** @description 应用-岗位 tree结构 第一层是应用第二层是岗位 */
            appPosts?: components["schemas"]["SysApplicationVo"][];
            /** @description 应用-角色 tree结构 第一层是应用第二层是角色 */
            appRoles?: components["schemas"]["SysApplicationVo"][];
            /** @description 已拥有标段 */
            bidIds?: string[];
            /** @description 标段下拉框 */
            bidOptions?: components["schemas"]["WbsBidOptionVo"][];
            /** @description 岗位ID列表 */
            postIds?: string[];
            /** @description 岗位列表 */
            posts?: components["schemas"]["SysPostVo"][];
            /** @description 已拥有角色与标段配对信息 */
            roleBidList?: components["schemas"]["UserRoleBidBo"][];
            /** @description 角色ID列表 */
            roleIds?: string[];
            /** @description 角色列表 */
            roles?: components["schemas"]["SysRoleVo"][];
            /** @description 已拥有系统权限 */
            sysRoleIds?: string[];
            /** @description 可访问系统列表 */
            sysRoles?: components["schemas"]["SysApplicationVo"][];
            user?: components["schemas"]["SysUserVo"];
        };
        SysUserTreeVo: {
            /** @description 用户昵称 */
            nickName?: string;
            /** @description 用户ID */
            userId?: string;
            /** @description 用户账号 */
            userName?: string;
        };
        /** @description 用户信息视图对象 sys_user */
        SysUserVo: {
            /** @description 头像地址 */
            avatar?: string;
            /** @description 公司ID */
            companyId?: string;
            /**
             * Format: date-time
             * @description 创建时间
             */
            createTime?: string;
            dept?: components["schemas"]["SysDeptVo"];
            /** @description 部门ID */
            deptId?: string;
            /** @description 部门名称 */
            deptName?: string;
            /** @description 用户邮箱 */
            email?: string;
            /**
             * Format: date-time
             * @description 最后登录时间
             */
            loginDate?: string;
            /** @description 最后登录IP */
            loginIp?: string;
            /** @description 用户昵称 */
            nickName?: string;
            /** @description 手机号码 */
            phonenumber?: string;
            /** @description 岗位组 */
            postIds?: string[];
            /** @description 备注 */
            remark?: string;
            /** @description 数据权限 当前角色ID */
            roleId?: string;
            /** @description 角色组 */
            roleIds?: string[];
            /** @description 角色对象 */
            roles?: components["schemas"]["SysRoleVo"][];
            /** @description 用户性别（0男 1女 2未知） */
            sex?: string;
            /** @description 帐号状态（0正常 1停用） */
            status?: string;
            /** @description 租户ID */
            tenantId?: string;
            /**
             * Format: int32
             * @description 部门类型(非必填)：0：业主， 1:施工，2:勘察设计，3:监理服务，4:其他，5:材料和设备采购，6:EPC, 7:勘察，8：设计，9：材料采购，10：设备采购
             */
            type?: number;
            /** @description 同一个微信开放平台帐号下的唯一id */
            unionid?: string;
            /** @description 用户ID */
            userId?: string;
            /** @description 用户账号 */
            userName?: string;
            /** @description 用户类型（sys_user系统用户） */
            userType?: string;
        };
        TreeNodeConfig: {
            childrenKey?: string;
            /** Format: int32 */
            deep?: number;
            idKey?: string;
            nameKey?: string;
            parentIdKey?: string;
            weightKey?: string;
        };
        TreeString: {
            config?: components["schemas"]["TreeNodeConfig"];
            empty?: boolean;
            id?: string;
            name?: {
                empty?: boolean;
            };
            parentId?: string;
            weight?: Record<string, never>;
        } & {
            [key: string]: Record<string, never>;
        };
        /** @description 登录用户信息 */
        UserInfoVo: {
            /** @description 菜单权限 */
            permissions?: string[];
            /** @description 角色权限 */
            roles?: string[];
            user?: components["schemas"]["SysUserVo"];
        };
        /** @description 用户角色与标段配对信息. */
        UserRoleBidBo: {
            /** @description 标段ID */
            bidId?: string;
            /** @description 角色ID */
            roleId?: string;
        };
        WbsBidOptionVo: {
            /** @description 数据id */
            id?: string;
            /** @description 名称 */
            name?: string;
            /** @description 类型 */
            typeStr?: string;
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
    getInfo_10: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /**
                 * @description 部门ID
                 * @example
                 */
                deptId: string;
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
                    "*/*": components["schemas"]["RSysDeptVo"];
                };
            };
        };
    };
    getDeptAndUserTree: {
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
                    "*/*": components["schemas"]["RListSysDeptAndUserVo"];
                };
            };
        };
    };
    getDeptUserSelectTree: {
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
                    "*/*": components["schemas"]["RListDeptUserTreeSelectVo"];
                };
            };
        };
    };
    getDeptUserSelectTreeByLonginUserInfoDept: {
        parameters: {
            query?: {
                /** @example  */
                deptId?: string;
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
                    "*/*": components["schemas"]["RListDeptUserTreeSelectVo"];
                };
            };
        };
    };
    list_13: {
        parameters: {
            query: {
                /**
                 * @example {
                 *       "abbreviate": "<string>",
                 *       "createBy": "<integer>",
                 *       "createDept": "<string>",
                 *       "createTime": "<string>",
                 *       "deptCode": "<string>",
                 *       "deptId": "<string>",
                 *       "deptName": "<string>",
                 *       "deptRoles": "<string>,<string>",
                 *       "email": "<string>",
                 *       "leader": "<integer>",
                 *       "natureType": "<integer>",
                 *       "orderNum": "<integer>",
                 *       "params": {},
                 *       "parentId": "<string>",
                 *       "phone": "<string>",
                 *       "status": "<string>",
                 *       "type": "<integer>",
                 *       "updateBy": "<integer>",
                 *       "updateTime": "<string>",
                 *       "winDeptId": "<string>"
                 *     }
                 */
                dept: components["schemas"]["SysDeptBo"];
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
                    "*/*": components["schemas"]["PageDataVoSysDeptVo"];
                };
            };
        };
    };
    excludeChild: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /**
                 * @description 部门ID
                 * @example
                 */
                deptId: string;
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
                    "*/*": components["schemas"]["RListSysDeptVo"];
                };
            };
        };
    };
    getInfo_9: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /**
                 * @description 字典code
                 * @example
                 */
                dictCode: string;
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
                    "*/*": components["schemas"]["RSysDictDataVo"];
                };
            };
        };
    };
    list_12: {
        parameters: {
            query: {
                /**
                 * @example {
                 *       "createBy": "<integer>",
                 *       "createDept": "<string>",
                 *       "createTime": "<string>",
                 *       "cssClass": "<string>",
                 *       "dictCode": "<integer>",
                 *       "dictLabel": "<string>",
                 *       "dictSort": "<integer>",
                 *       "dictType": "<string>",
                 *       "dictValue": "<string>",
                 *       "isDefault": "<string>",
                 *       "listClass": "<string>",
                 *       "params": {},
                 *       "remark": "<string>",
                 *       "updateBy": "<integer>",
                 *       "updateTime": "<string>"
                 *     }
                 */
                dictData: components["schemas"]["SysDictDataBo"];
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
                    "*/*": components["schemas"]["PageDataVoSysDictDataVo"];
                };
            };
        };
    };
    dictType: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /**
                 * @description 字典类型
                 * @example
                 */
                dictType: string;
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
                    "*/*": components["schemas"]["RListSysDictDataVo"];
                };
            };
        };
    };
    getInfo_8: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /**
                 * @description 字典ID
                 * @example
                 */
                dictId: string;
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
                    "*/*": components["schemas"]["RSysDictTypeVo"];
                };
            };
        };
    };
    list_11: {
        parameters: {
            query: {
                /**
                 * @example {
                 *       "createBy": "<integer>",
                 *       "createDept": "<string>",
                 *       "createTime": "<string>",
                 *       "dictId": "<integer>",
                 *       "dictName": "<string>",
                 *       "dictType": "<string>",
                 *       "params": {},
                 *       "remark": "<string>",
                 *       "updateBy": "<integer>",
                 *       "updateTime": "<string>"
                 *     }
                 */
                dictType: components["schemas"]["SysDictTypeBo"];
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
                    "*/*": components["schemas"]["PageDataVoSysDictTypeVo"];
                };
            };
        };
    };
    optionselect_2: {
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
                    "*/*": components["schemas"]["RListSysDictTypeVo"];
                };
            };
        };
    };
    getInfo_1: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /**
                 * @description 用户ID
                 * @example
                 */
                userId: string;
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
                    "*/*": components["schemas"]["RSysUserInfoVo"];
                };
            };
        };
    };
    authRole: {
        parameters: {
            query?: never;
            header: {
                /** @example  */
                nickName: string;
            };
            path: {
                /**
                 * @description 用户ID
                 * @example
                 */
                userId: string;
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
                    "*/*": components["schemas"]["RSysUserInfoVo"];
                };
            };
        };
    };
    deptTree: {
        parameters: {
            query: {
                /**
                 * @example {
                 *       "abbreviate": "<string>",
                 *       "createBy": "<integer>",
                 *       "createDept": "<string>",
                 *       "createTime": "<string>",
                 *       "deptCode": "<string>",
                 *       "deptId": "<string>",
                 *       "deptName": "<string>",
                 *       "deptRoles": "<string>,<string>",
                 *       "email": "<string>",
                 *       "leader": "<integer>",
                 *       "natureType": "<integer>",
                 *       "orderNum": "<integer>",
                 *       "params": {},
                 *       "parentId": "<string>",
                 *       "phone": "<string>",
                 *       "status": "<string>",
                 *       "type": "<integer>",
                 *       "updateBy": "<integer>",
                 *       "updateTime": "<string>",
                 *       "winDeptId": "<string>"
                 *     }
                 */
                dept: components["schemas"]["SysDeptBo"];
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
                    "*/*": components["schemas"]["RListTreeString"];
                };
            };
        };
    };
    deptTree_1: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @example  */
                appId: string;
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
                    "*/*": components["schemas"]["RListTreeString"];
                };
            };
        };
    };
    getInfo: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 用户信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RUserInfoVo"];
                };
            };
        };
    };
    getLoginInfo: {
        parameters: {
            query: {
                /** @example  */
                appId: string;
                /** @example  */
                userId: string;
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
                    "*/*": components["schemas"]["RLoginUser"];
                };
            };
        };
    };
    getUserListByDeptId: {
        parameters: {
            query: {
                /** @example  */
                deptId: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 用户列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RListSysUserVo"];
                };
            };
        };
    };
    isUserNameExist: {
        parameters: {
            query: {
                /** @example  */
                userName: string;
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
                    "*/*": components["schemas"]["RInteger"];
                };
            };
        };
    };
    list: {
        parameters: {
            query: {
                /**
                 * @example {
                 *       "isAsc": "<string>",
                 *       "orderByColumn": "<string>",
                 *       "pageNum": "<integer>",
                 *       "pageSize": "<integer>"
                 *     }
                 */
                pageQuery: components["schemas"]["PageQuery"];
                /**
                 * @example {
                 *       "appId": "<string>",
                 *       "auditStatus": "<integer>",
                 *       "bidIds": "<string>,<string>",
                 *       "createBy": "<integer>",
                 *       "createDept": "<string>",
                 *       "createTime": "<string>",
                 *       "deptId": "<string>",
                 *       "email": "<string>",
                 *       "idCard": "<string>",
                 *       "nickName": "<string>",
                 *       "params": {},
                 *       "password": "<string>",
                 *       "phonenumber": "<string>",
                 *       "postIds": "<string>,<string>",
                 *       "projectSummaryId": "<string>",
                 *       "remark": "<string>",
                 *       "roleBidList": "<string>,<string>",
                 *       "roleId": "<integer>",
                 *       "roleIds": "<string>,<string>",
                 *       "roleKeys": "<string>,<string>",
                 *       "sex": "<string>",
                 *       "sourceRemark": "<string>",
                 *       "status": "<string>",
                 *       "superAdmin": "<boolean>",
                 *       "type": "<integer>",
                 *       "updateBy": "<integer>",
                 *       "updateTime": "<string>",
                 *       "userId": "<integer>",
                 *       "userName": "<string>",
                 *       "userType": "<string>"
                 *     }
                 */
                user: components["schemas"]["SysUserBo"];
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
                    "*/*": components["schemas"]["PageDataVoSysUserVo"];
                };
            };
        };
    };
    listByDept: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @example  */
                deptId: string;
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
                    "*/*": components["schemas"]["RListSysUserVo"];
                };
            };
        };
    };
    profile: {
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
                    "*/*": components["schemas"]["RProfileVo"];
                };
            };
        };
    };
}
