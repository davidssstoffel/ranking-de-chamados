/**
 * Leitor mínimo de planilhas .xlsx (só texto e números da primeira aba), sem dependências.
 * Um .xlsx é um zip com XML dentro; usamos o zlib do Node para descompactar.
 */
import { inflateRawSync } from "node:zlib";

function unzip(buf: Buffer): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("Arquivo não é um .xlsx válido.");
  const total = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < total && n < 400; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28);
    const elen = buf.readUInt16LE(p + 30);
    const clen = buf.readUInt16LE(p + 32);
    const off = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nlen);
    p += 46 + nlen + elen + clen;
    if (!/^xl\/(sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/.test(name)) continue;
    const ln = buf.readUInt16LE(off + 26), le = buf.readUInt16LE(off + 28);
    const raw = buf.subarray(off + 30 + ln + le, off + 30 + ln + le + csize);
    files.set(name, method === 0 ? Buffer.from(raw) : inflateRawSync(raw, { maxOutputLength: 20 * 1024 * 1024 }));
  }
  return files;
}

function unxml(s: string): string {
  return s
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, "&");
}

function textOf(xml: string): string {
  let out = "";
  const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) out += unxml(m[1] ?? "");
  return out;
}

function colIndex(ref: string): number {
  let n = 0;
  for (const ch of ref.replace(/[0-9]/g, "")) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Lê a primeira aba e devolve uma matriz de textos (linhas x colunas). */
export function readXlsx(buf: Buffer): string[][] {
  const files = unzip(buf);
  const shared: string[] = [];
  const sx = files.get("xl/sharedStrings.xml")?.toString("utf8") ?? "";
  const sre = /<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g;
  let m: RegExpExecArray | null;
  while ((m = sre.exec(sx))) shared.push(textOf(m[1] ?? ""));
  const names = [...files.keys()].filter((k) => k.startsWith("xl/worksheets/")).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const first = names[0];
  if (!first) throw new Error("Planilha sem abas.");
  const xml = files.get(first)!.toString("utf8");
  const rows: string[][] = [];
  const rre = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  while ((m = rre.exec(xml)) && rows.length < 3000) {
    const row: string[] = [];
    const cre = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let c: RegExpExecArray | null;
    while ((c = cre.exec(m[1] ?? ""))) {
      const attrs = c[1] ?? "", body = c[2] ?? "";
      const ref = /\br="([A-Z]+)\d+"/.exec(attrs)?.[1] ?? "";
      const type = /\bt="(\w+)"/.exec(attrs)?.[1] ?? "";
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? "";
      let val = "";
      if (type === "s") val = shared[Number(v)] ?? "";
      else if (type === "inlineStr") val = textOf(body);
      else val = unxml(v);
      if (ref) row[colIndex(ref)] = val;
    }
    for (let i = 0; i < row.length; i++) if (row[i] === undefined) row[i] = "";
    rows.push(row);
  }
  return rows;
}

/** Número de série de data do Excel -> "dd/mm/aaaa hh:mm:ss" (hora de relógio, sem fuso). */
export function serialToBr(serial: number): string {
  const d = new Date(Math.round((serial - 25569) * 864e5));
  const p = (n: number) => String(n).padStart(2, "0");
  return p(d.getUTCDate()) + "/" + p(d.getUTCMonth() + 1) + "/" + d.getUTCFullYear() + " " + p(d.getUTCHours()) + ":" + p(d.getUTCMinutes()) + ":" + p(d.getUTCSeconds());
}
