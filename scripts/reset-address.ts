// Domaine mal réglé et interface injoignable : revient à l'adresse de l'installation.
import { pool, queryMany } from '../src/platform/core/database.ts'

await queryMany("DELETE FROM platform_settings WHERE key = 'adresse'")
console.log('Adresse réinitialisée. Redémarrer : sudo systemctl restart nkserv-platform')
await pool.end()
