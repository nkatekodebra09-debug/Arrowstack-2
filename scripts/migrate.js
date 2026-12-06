require('dotenv').config();

const fs = require('node:fs/promises');
const path = require('node:path');
const pool = require('../src/config/db');

async function runMigrations() {
    const directory = path.join(__dirname, '..', 'database', 'migrations');
    const files = (await fs.readdir(directory))
        .filter(file => file.endsWith('.sql'))
        .sort();

    await pool.query(`
        CREATE TABLE IF NOT EXISTS public.schema_migrations (
            filename text PRIMARY KEY,
            applied_at timestamptz NOT NULL DEFAULT NOW()
        )
    `);

    for (const filename of files) {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            const applied = await client.query(
                'SELECT 1 FROM public.schema_migrations WHERE filename = $1',
                [filename],
            );
            if (applied.rowCount) {
                await client.query('COMMIT');
                continue;
            }

            const sql = await fs.readFile(path.join(directory, filename), 'utf8');
            await client.query(sql);
            await client.query(
                'INSERT INTO public.schema_migrations (filename) VALUES ($1)',
                [filename],
            );
            await client.query('COMMIT');
            console.log(`Applied migration ${filename}`);
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }
}

runMigrations()
    .catch(error => {
        console.error('Database migration failed:', error.code || error.name);
        process.exitCode = 1;
    })
    .finally(() => pool.end());
