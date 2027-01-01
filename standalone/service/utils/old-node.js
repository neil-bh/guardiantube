// SPDX-License-Identifier: GPL-3.0-only
// GuardianTube: TVs from 2017 run Node 4.4.3, which has no Buffer.alloc and a Buffer.from that only copies lists. Packages
// with security fixes need both. Does nothing on any newer Node. Must be loaded before every other package.
'use strict';

if (!Buffer.alloc) {
    const B = Buffer;
    // Buffer.from is inherited and read-only there, so a plain assignment fails.
    const add = (name, value) => Object.defineProperty(B, name, { value, writable: true, configurable: true });
    add('from', (value, encodingOrOffset, length) => {
        if (typeof value === 'number') throw new TypeError('"value" argument must not be a number');
        // Node 4.4.3 ignores the offset and length of an ArrayBuffer, so the part is cut out first.
        if (value instanceof ArrayBuffer && (encodingOrOffset || length !== undefined)) {
            const start = encodingOrOffset || 0;
            return new B(value.slice(start, length === undefined ? undefined : start + length));
        }
        return new B(value, encodingOrOffset);
    });
    add('allocUnsafe', (size) => new B(size));
    add('allocUnsafeSlow', B.allocUnsafe);
    add('alloc', (size, fill, encoding) => {
        const buffer = new B(size);
        // An empty fill would leave old memory in the buffer.
        return fill === undefined || fill === '' ? buffer.fill(0) : buffer.fill(fill, 0, size, encoding);
    });
}
