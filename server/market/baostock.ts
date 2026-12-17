import { createConnection } from 'node:net'
import { crc32, inflateSync } from 'node:zlib'
import { beginExternal } from '../external.js'
import { date, requireValue } from '../core.js'

// BaoStock frames have a fixed 21-byte header. Only history replies are compressed.
export async function turnoverHistory() {
  const socket = createConnection({ host: 'public-api.baostock.com', port: 10030, family: 4 })
  const div = '\x01',
    end = '<![CDATA[]]>\n'
  const exchange = async (type: string, args: string[]): Promise<string[][]> => {
    const data = args.join(div),
      message = ['00.9.30', type, data.length.toString().padStart(10, '0')].join(div) + data
    let bytes = Buffer.alloc(0)
    const result = await new Promise<Buffer>((resolve, reject) => {
      const timer = setTimeout(() => finish(new Error('timeout')), 12000)
      function finish(e?: Error) {
        clearTimeout(timer)
        socket.off('data', next)
        socket.off('error', finish)
        if (e) reject(e)
        else resolve(bytes)
      }
      function next(chunk: Buffer) {
        bytes = Buffer.concat([bytes, chunk])
        if (bytes.length > 2000000) return finish(new Error('oversized frame'))
        if (bytes.subarray(-end.length).toString() === end) finish()
      }
      socket.once('error', finish)
      socket.on('data', next)
      socket.write(message + div + crc32(message) + '\n')
    })
    const [, kind, length] = result.subarray(0, 21).toString().split(div)
    const body = result.subarray(21, 21 + Number(length))
    const fields = (kind === '96' ? inflateSync(body, { maxOutputLength: 4000000 }) : body)
      .toString()
      .split(div)
    requireValue(fields[0] === '0', 'BaoStock 查询失败', 502)
    return fields[6] ? JSON.parse(fields[6]).record : []
  }
  const query = async (type: string, args: string[]) => {
    const finish = beginExternal('TCP', 'public-api.baostock.com:10030/' + args[0])
    try {
      const data = await exchange(type, args)
      finish(null)
      return data
    } catch (error) {
      finish(null, 'BaoStock 查询失败')
      throw error
    }
  }
  try {
    const id = 'anonymous',
      start = date(Date.now() - 180 * 86400000),
      today = date()
    await query('00', ['login', id, '123456', '0'])
    const calendar = await query('33', ['query_trade_dates', id, '1', '2000', start, today])
    const history = async (code: string) =>
      new Map(
        (
          await query('95', [
            'query_history_k_data_plus',
            id,
            '1',
            '2000',
            code,
            'date,volume,amount',
            start,
            date(Date.now() - 86400000),
            'd',
            '3',
          ])
        ).map(([day, v, a]) => [day, [+v, +a]]),
      )
    const sh = await history('sh.000001'),
      sz = await history('sz.399001')
    await query('02', ['logout', id, new Date().toISOString().replace(/\D/g, '').slice(0, 14)])
    const trading = calendar.filter(([, v]) => v === '1').map((r) => r[0])
    const rows = trading
      .filter((day) => day < today)
      .slice(-60)
      .map((day) => {
        const a = sh.get(day),
          b = sz.get(day)
        requireValue(a && b && [...a, ...b].every((v) => v > 0), '成交量额不完整', 502)
        return { date: day, volume: Math.round(a[0] + b[0]), amount: Math.round(a[1] + b[1]) }
      })
    requireValue(rows.length === 60, '成交历史不完整', 502)
    return { trading, rows, day: today }
  } finally {
    socket.destroy()
  }
}
