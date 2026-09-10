import { describe, expect, it } from 'vitest';
import { createCsvStream, csvEscapeField } from './csv';

async function readAll(stream: ReadableStream<Uint8Array>): Promise<string> {
	const reader = stream.getReader();
	const decoder = new TextDecoder();
	let out = '';
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		out += decoder.decode(value);
	}
	return out;
}

describe('csvEscapeField', () => {
	it('leaves plain fields alone', () => {
		expect(csvEscapeField('plain')).toBe('plain');
	});

	it('quotes fields containing a comma, doubling embedded quotes', () => {
		expect(csvEscapeField('a,b')).toBe('"a,b"');
		expect(csvEscapeField('has "quote"')).toBe('"has ""quote"""');
		expect(csvEscapeField('line\nbreak')).toBe('"line\nbreak"');
	});
});

describe('createCsvStream', () => {
	it('emits a header row then one row per record, JSON-stringifying non-primitive cells and quoting where RFC 4180 requires it', async () => {
		const rows = [
			{ a: 'x,y', b: 1, c: null },
			{ a: 'plain', b: 2, c: [1, 2] }
		];
		const text = await readAll(createCsvStream(rows, ['a', 'b', 'c']));
		const lines = text.split('\r\n').filter((l) => l.length > 0);
		expect(lines).toEqual(['a,b,c', '"x,y",1,', 'plain,2,"[1,2]"']);
	});

	it('produces just the header for an empty row set', async () => {
		const text = await readAll(createCsvStream([], ['a', 'b']));
		expect(text).toBe('a,b\r\n');
	});
});
