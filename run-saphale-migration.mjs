import fs from 'fs';
import path from 'path';

// Parse .env.local variables first
try {
  const envPath = path.resolve('.env.local');
  if (fs.existsSync(envPath)) {
    const envContent = fs.readFileSync(envPath, 'utf8');
    envContent.split(/\r?\n/).forEach((line) => {
      const trimmed = line.trim();
      if (trimmed && !trimmed.startsWith('#')) {
        const index = trimmed.indexOf('=');
        if (index !== -1) {
          const key = trimmed.substring(0, index).trim();
          const val = trimmed.substring(index + 1).trim();
          process.env[key] = val;
        }
      }
    });
  }
} catch (e) {
  console.warn('Failed to parse .env.local file:', e.message);
}

async function run() {
  console.log('Connecting to database...');
  if (!process.env.DATABASE_URL && !process.env.POSTGRES_URL) {
    console.error('DATABASE_URL is not set!');
    process.exit(1);
  }

  const { getDbClient } = await import('./lib/postgres.js');
  const client = await getDbClient();

  try {
    const sqlPath = path.resolve('db_migration_saphale_marathon_2026.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');
    console.log('Executing Saphale Lions Hill Marathon 2026 migration...');
    await client.query(sql);

    const categories = await client.query(
      'SELECT code, label, distance_km, payment_required FROM race_categories ORDER BY distance_km ASC'
    );
    console.log('Seeded race_categories:', categories.rows);
    console.log('Saphale Lions Hill Marathon 2026 database setup completed successfully!');
  } catch (error) {
    console.error('Migration failed:', error);
    process.exitCode = 1;
  } finally {
    client.release();
    process.exit();
  }
}

run();
