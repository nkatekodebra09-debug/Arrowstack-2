const { readdirSync } = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const roots = ['src', 'projects', 'scripts', 'test', 'test-support'];
const files = [];

function collect(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const filename = path.join(directory, entry.name);
        if (entry.isDirectory()) {
            collect(filename);
        } else if (entry.isFile() && filename.endsWith('.js')) {
            files.push(filename);
        }
    }
}

for (const root of roots) {
    try {
        collect(path.join(__dirname, '..', root));
    } catch (error) {
        if (error.code !== 'ENOENT') {
            throw error;
        }
    }
}

for (const filename of files) {
    const result = spawnSync(process.execPath, ['--check', filename], { stdio: 'inherit' });
    if (result.status !== 0) {
        process.exit(result.status || 1);
    }
}

console.log(`Syntax checked ${files.length} JavaScript files.`);
