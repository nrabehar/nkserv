import { queryMany } from '../../core/database.ts'

export const currentPrices = () =>
  queryMany(
    'SELECT DISTINCT ON (metric) metric, unit_price::float AS "unitPrice", valid_from AS "validFrom" FROM prices ORDER BY metric, valid_from DESC, id DESC',
  )
