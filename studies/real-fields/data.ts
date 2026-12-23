/**
 * Fetches the upstream data at pinned commits, checks SHA-256, and converts the parts the study needs to JSON in .work/data.
 * Nothing upstream is committed here. The pickle and RData readers build plain values only; they never run code from the file.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, inflateRawSync } from 'node:zlib';

const RAW = 'https://raw.githubusercontent.com';
const PYVF = `${RAW}/mohaEs/PyVisualField/3445476bfacb65a8af1155491ecfa69cbad56b70/src/PyVisualFields/pkl_files`;
export const SOURCES = {
	normals: { url: `${PYVF}/vfctrSunyiu24d2.pkl`, sha256: '7b686ca4f6e9558597043567e9f27d2912be258207cad457c68d83bf80308878' },
	glaucoma: { url: `${PYVF}/vfpwgRetest24d2.pkl`, sha256: '5b2599de61ebd492f84c251552ed1616920576a022c2f3722ffa5de7576e3ca6' },
	responseTimes: { url: `${RAW}/turpinandrew/OPI/dd9dbf97914d23c387bb2889b6e57e03bc30b115/pkg/OPI/data/RtDbUnits.RData`, sha256: '168d52e3fb9a8adf0b7b531de62f34c3b9d7bb9566d682314661862c6c609db5' },
	clinic: { url: `${RAW}/uw-biomedical-ml/uwhvf/0c07384b1345aca702f503a959d8815ff0bfa17a/CSV/VF_Data.csv`, sha256: '5b6999ca0ca229a93b1aacc44bbac7f68eb28962ace0aa9ef31e7fca28fb6b0e' }
};
/** Supplement 2 of doi:10.1016/j.dib.2018.09.079; the publisher has no stable direct link, so save it under this name by hand. */
export const IOWA = { file: 'Lit/1-s2.0-S2352340918311570-mmc2.xlsx', sha256: '13a6ff66583859c7c373869905d4af953e8bf96722da4246395a6f161bb8b737' };

export type Table = Record<string, (number | string)[]>;
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
function check(b: Buffer, want: string, name: string): Buffer {
	if (sha(b) !== want) throw new Error(`${name}: checksum differs from the version this study used`);
	return b;
}

// ---- pandas pickle (protocol 5), only the opcodes these files use ----
type Obj = { cls: string; args: any[]; state?: any };
const MARK = Symbol('mark');
function numbers(b: Buffer, code: string): number[] {
	const step = code === 'i4' ? 4 : 8;
	if (!['i4', 'i8', 'f8'].includes(code)) throw new Error(`unsupported dtype ${code}`);
	return Array.from({ length: b.length / step }, (_, i) => (code === 'f8' ? b.readDoubleLE(i * 8) : code === 'i4' ? b.readInt32LE(i * 4) : Number(b.readBigInt64LE(i * 8))));
}
function unpickle(b: Buffer): any {
	let p = 0;
	const st: any[] = [], memo: any[] = [];
	const cut = () => { const i = st.lastIndexOf(MARK), v = st.splice(i); v.shift(); return v; };
	const take = (n: number) => { p += n; if (p > b.length) throw new Error('truncated pickle'); return b.subarray(p - n, p); };
	const make = (cls: string, args: any[]): Obj => ({ cls, args });
	for (;;) {
		const op = b[p++];
		switch (op) {
			case 0x80: p++; break; // PROTO
			case 0x95: p += 8; break; // FRAME
			case 0x28: st.push(MARK); break;
			case 0x94: memo.push(st[st.length - 1]); break; // MEMOIZE
			case 0x68: st.push(memo[b[p++]]); break; // BINGET
			case 0x6a: st.push(memo[take(4).readUInt32LE()]); break; // LONG_BINGET
			case 0x4a: st.push(take(4).readInt32LE()); break;
			case 0x4b: st.push(b[p++]); break;
			case 0x4d: st.push(take(2).readUInt16LE()); break;
			case 0x42: st.push(take(take(4).readUInt32LE())); break; // BINBYTES
			case 0x43: st.push(take(b[p++])); break; // SHORT_BINBYTES
			case 0x96: st.push(take(Number(take(8).readBigUInt64LE()))); break; // BYTEARRAY8
			case 0x8c: st.push(take(b[p++]).toString('utf8')); break; // SHORT_BINUNICODE
			case 0x7d: st.push({}); break;
			case 0x5d: case 0x29: st.push([]); break; // EMPTY_LIST, EMPTY_TUPLE
			case 0x88: st.push(true); break;
			case 0x89: st.push(false); break;
			case 0x4e: st.push(null); break;
			case 0x74: st.push(cut()); break;
			case 0x85: st.push([st.pop()]); break;
			case 0x86: st.push(st.splice(-2)); break;
			case 0x87: st.push(st.splice(-3)); break;
			case 0x65: { const v = cut(); st[st.length - 1].push(...v); break; } // APPENDS
			case 0x73: { const [k, v] = st.splice(-2); st[st.length - 1][k] = v; break; }
			case 0x75: { const v = cut(), d = st[st.length - 1]; for (let i = 0; i < v.length; i += 2) d[v[i]] = v[i + 1]; break; }
			case 0x93: { const [m, n] = st.splice(-2); st.push(`${m}.${n}`); break; } // STACK_GLOBAL: kept as a name, never imported
			case 0x81: case 0x52: { const a = st.pop(), c = st.pop(); st.push(make(c, a)); break; } // NEWOBJ, REDUCE
			case 0x62: { const s = st.pop(); st[st.length - 1].state = s; break; } // BUILD
			case 0x2e: return st.pop();
			default: throw new Error(`pickle opcode 0x${op.toString(16)} at ${p - 1} not supported`);
		}
	}
}
function values(o: Obj): { v: any[]; shape: number[]; fortran: boolean } | null {
	if (o.cls.endsWith('._frombuffer')) return { v: numbers(o.args[0], o.args[1].args[0]), shape: o.args[2], fortran: o.args[3] === 'F' };
	if (o.cls.endsWith('._reconstruct')) {
		const [, shape, dt, fortran, data] = o.state;
		return { v: Buffer.isBuffer(data) ? numbers(data, dt.args[0]) : data, shape, fortran };
	}
	return null; // dates; not needed
}
function pandasTable(b: Buffer): Table {
	const mgr = unpickle(b).state._mgr as Obj, [blocks, axes] = mgr.args as [Obj[], Obj[]];
	const cols = values(axes[0].args[1].data)!.v as string[], out: Table = {};
	for (const bl of blocks) {
		const a = values(bl.args[0]);
		if (!a) continue;
		const [nr, nc] = a.shape, pl = bl.args[1] as Obj;
		const at = pl.cls === 'builtins.slice' ? Array.from({ length: nr }, (_, i) => pl.args[0] + i * (pl.args[2] ?? 1)) : (values(pl)!.v as number[]);
		at.forEach((c, k) => (out[cols[c]] = Array.from({ length: nc }, (_, j) => a.v[a.fortran ? j * nr + k : k * nc + j])));
	}
	return out;
}

// ---- R workspace (gzip, XDR), enough for one numeric data frame ----
function rNumericColumns(z: Buffer): number[][] {
	const b = gunzipSync(z);
	let p = 5;
	if (b.toString('latin1', 0, 5) !== 'RDX2\n' && b.toString('latin1', 0, 5) !== 'RDX3\n') throw new Error('not an R workspace');
	p += 2; // "X\n"
	const int = () => { p += 4; return b.readInt32BE(p - 4); };
	const ver = int(); p += 8; if (ver === 3) p += int();
	const cols: number[][] = [], refs: unknown[] = [];
	const item = (): any => {
		const f = int(), t = f & 255, attr = !!(f & 512), tag = !!(f & 1024);
		if (t === 254 || t === 253 || t === 242) return null;
		if (t === 255) return refs[(f >> 8) - 1];
		if (t === 1) { const s = item(); refs.push(s); return s; }
		if (t === 2) { if (attr) item(); if (tag) item(); item(); item(); return null; }
		if (t === 9) { const n = int(); if (n < 0) return null; p += n; return b.toString('utf8', p - n, p); }
		const n = int(); let v: any;
		if (t === 13 || t === 10) v = Array.from({ length: n }, int);
		else if (t === 14) { v = Array.from({ length: n }, (_, i) => b.readDoubleBE(p + i * 8)); p += n * 8; cols.push(v); }
		else if (t === 16 || t === 19) v = Array.from({ length: n }, item);
		else throw new Error(`R type ${t} not supported`);
		if (attr) item();
		return v;
	};
	item();
	return cols;
}

// ---- xlsx: zip central directory + sheet XML ----
export function xlsx(b: Buffer): Record<string, Record<string, string>[]> {
	const files = new Map<string, string>();
	let e = b.length - 22; while (b.readUInt32LE(e) !== 0x06054b50) e--;
	let p = b.readUInt32LE(e + 16);
	for (let i = 0; i < b.readUInt16LE(e + 10); i++) {
		const n = b.readUInt16LE(p + 28), at = b.readUInt32LE(p + 42), size = b.readUInt32LE(p + 20), name = b.toString('utf8', p + 46, p + 46 + n);
		const start = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), raw = b.subarray(start, start + size);
		if (name.endsWith('.xml')) files.set(name, (b.readUInt16LE(p + 10) === 8 ? inflateRawSync(raw) : raw).toString('utf8'));
		p += 46 + n + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
	}
	const strings = [...(files.get('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => [...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((t) => t[1]).join(''));
	const names = [...files.get('xl/workbook.xml')!.matchAll(/<sheet [^>]*?name="([^"]+)"/g)].map((m) => m[1]);
	return Object.fromEntries(names.map((name, i) => {
		const rows = [...files.get(`xl/worksheets/sheet${i + 1}.xml`)!.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map((r) =>
			Object.fromEntries([...r[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*)>(?:<f>[^<]*<\/f>)?<v>([^<]*)<\/v><\/c>/g)].map((c) => [c[1], / t="s"/.test(c[2]) ? strings[+c[3]] : c[3]])));
		const head = rows[0];
		return [name, rows.slice(1).map((r) => Object.fromEntries(Object.entries(head).map(([c, h]) => [h, r[c]])))];
	}));
}

/** One eye per patient: the latest three tests taken within three years. The eye is the right one for even patient numbers, if it qualifies. */
function clinicEyes(b: Buffer): Table {
	const [head, ...rows] = b.toString('utf8').trim().split(/\r?\n/).map((l) => l.replaceAll('"', '').split(','));
	const col = (n: string) => head.indexOf(n), [pat, side, age, time, first] = ['PatID', 'Eye', 'Age', 'Time_from_Baseline', 'Sens_1'].map(col);
	const eyes = new Map<string, string[][]>(), out: Table = { id: [], eye: [], age: [] };
	for (const r of rows) eyes.set(r[pat] + r[side], [...(eyes.get(r[pat] + r[side]) ?? []), r]);
	const latest = (k: string) => {
		const t = (eyes.get(k) ?? []).sort((x, y) => +x[time] - +y[time]);
		for (let i = t.length - 3; i >= 0; i--) if (+t[i + 2][time] - +t[i][time] <= 3 && +t[i][age] >= 18) return t.slice(i, i + 3);
	};
	for (const id of new Set(rows.map((r) => r[pat]))) {
		const sides = +id % 2 ? ['Left', 'Right'] : ['Right', 'Left'];
		for (const r of latest(id + sides[0]) ?? latest(id + sides[1]) ?? []) {
			out.id.push(id); out.eye.push(r[side]); out.age.push(+r[age]);
			for (let l = 1; l <= 54; l++) (out[`l${l}`] ??= []).push(+r[first + l - 1]);
		}
	}
	return out;
}

export async function prepare(work: string): Promise<void> {
	mkdirSync(`${work}/data`, { recursive: true });
	const get = async (k: keyof typeof SOURCES) => {
		const f = `${work}/data/${SOURCES[k].url.split('/').pop()}`;
		if (!existsSync(f)) {
			const r = await fetch(SOURCES[k].url);
			if (!r.ok) throw new Error(`${k}: HTTP ${r.status}`);
			writeFileSync(f, check(Buffer.from(await r.arrayBuffer()), SOURCES[k].sha256, k));
		}
		return check(readFileSync(f), SOURCES[k].sha256, k);
	};
	const [n, g, rt, c] = await Promise.all([get('normals'), get('glaucoma'), get('responseTimes'), get('clinic')]);
	const save = (k: string, v: unknown) => writeFileSync(`${work}/data/${k}.json`, JSON.stringify(v));
	save('normals', pandasTable(n));
	save('glaucoma', pandasTable(g));
	save('clinic', clinicEyes(c));
	const [Rt, Dist, Person] = rNumericColumns(rt);
	save('responseTimes', { Rt, Dist, Person });
	if (existsSync(IOWA.file)) save('iowa', xlsx(check(readFileSync(IOWA.file), IOWA.sha256, 'Iowa workbook')));
	else console.warn(`${IOWA.file} not found: the foveal section of the data summary is skipped (the simulation does not need it)`);
}
