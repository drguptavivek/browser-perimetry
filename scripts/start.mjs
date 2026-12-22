// A legal 20,000-presentation sync bundle exceeds adapter-node's default 512 KB limit.
process.env.BODY_SIZE_LIMIT ??= '32M';
await import('../build/index.js');
