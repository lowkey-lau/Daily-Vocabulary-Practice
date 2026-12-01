# 云函数部署

环境 ID：`ciyi-01-d6gg2deau1c856e76`

需要在微信开发者工具里分别部署：

0. 先在开发者工具里选择云环境：右键 `cloudfunctions` 根目录 → **选择云环境**，选 `ciyi-01-d6gg2deau1c856e76`；如果列表里没有，说明当前登录账号 / AppID 与这个环境不匹配
1. 右键 `cloudfunctions/login` → **上传并部署：云端安装依赖**
2. 右键 `cloudfunctions/syncProgress` → **上传并部署：云端安装依赖**
3. 右键 `cloudfunctions/family` → **上传并部署：云端安装依赖**

> 如果右键没有「选择云环境」，先完全退出开发者工具再重新打开项目，让 `project.config.json` 里的 `cloudfunctionRoot` 生效。云环境必须属于当前小程序 AppID `wx2aecf3ad971f1e01`。

部署后首次调用会尝试创建 `users`、`user_progress`、`families`、`family_members` 集合；如果控制台权限不允许自动创建，手动在云开发控制台建这四张集合即可。

当前同步：

- 登录 openid 与学习进度
- 云端家庭组、成员、邀请、共享家庭词库/词条

家庭主页的成员名单由 `family` 云函数返回（称呼、角色、加入时间及「我」标记，不返回成员 OpenID）。更新名单功能后需要重新部署 `cloudfunctions/family`；现有家庭重新查询即可，无需重新创建或邀请。尚无昵称 / 家庭关系时显示「家庭管理员」「家人 N」。

录音文件仍保存在本机，云端录音互通放第二阶段。
