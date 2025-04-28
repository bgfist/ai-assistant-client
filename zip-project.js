import fs from 'fs';
import path from 'path';
import archiver from 'archiver';

// 配置要包含的目录和文件
const TARGETS = [
    'data',
    'dist',
    'node_modules',
    'public',
    'server',
    'package.json'
];

// 创建输出文件流
const output = fs.createWriteStream(
    path.join(import.meta.dirname, 'project.zip')
);

// 初始化压缩器
const archive = archiver('zip', {
    zlib: { level: 9 } // 最高压缩率
});

// 监听压缩完成事件
output.on('close', () => {
    const size = (archive.pointer() / 1024 / 1024).toFixed(2);
    console.log(`✅ 压缩完成，共 ${size} MB`);
});

// 错误处理
archive.on('error', (err) => {
    console.error('❌ 压缩失败:', err);
    process.exit(1);
});

// 连接流
archive.pipe(output);

// 添加文件到压缩包
TARGETS.forEach(target => {
    const fullPath = path.join(import.meta.dirname, target);

    if (fs.existsSync(fullPath)) {
        if (fs.lstatSync(fullPath).isDirectory()) {
            archive.directory(fullPath, target);
            console.log(`📁 添加目录: ${target}`);
        } else {
            archive.file(fullPath, { name: target });
            console.log(`📄 添加文件: ${target}`);
        }
    } else {
        console.warn(`⚠️  未找到: ${target}`);
    }
});

// 执行压缩
archive.finalize();