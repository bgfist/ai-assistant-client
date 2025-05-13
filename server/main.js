// 直接设置为生产环境
process.env.NODE_ENV = 'production';

console.log(`Server main.js: Running in ${process.env.NODE_ENV} mode`);

// 确保在导入其他模块前设置好环境变量
import('../dist/web-client.js').then((module) => {
    console.log('Server main.js: Web client module loaded');
});