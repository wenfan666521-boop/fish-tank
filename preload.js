// uTools 预加载脚本
// 功能入口由 plugin.json 的 features 定义，当前没有需要注入到插件页面的 API。
// 这里保留一个空的 window.exports 以维持现有装配行为（uTools 旧版通过 window.exports 注册功能）。

window.exports = {
    nothing: function() {}
};
