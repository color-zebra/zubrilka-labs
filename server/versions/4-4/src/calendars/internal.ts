import { BlockList } from 'node:net';
import type { LookupAddress } from 'node:dns';

/** Диапазоны, которые бывают только внутри: свой компьютер, своя сеть, служебный адрес облака. */
const inner = new BlockList();
inner.addSubnet('0.0.0.0', 8);
inner.addSubnet('10.0.0.0', 8);
inner.addSubnet('100.64.0.0', 10);
inner.addSubnet('127.0.0.0', 8);
inner.addSubnet('169.254.0.0', 16);
inner.addSubnet('172.16.0.0', 12);
inner.addSubnet('192.168.0.0', 16);
inner.addSubnet('::', 127, 'ipv6');
inner.addSubnet('fc00::', 7, 'ipv6');
inner.addSubnet('fe80::', 10, 'ipv6');

/** Есть ли среди найденных адресов внутренний. */
export const hasInternal = (found: LookupAddress[]) =>
  found.some(({ address, family }) => inner.check(address, family === 6 ? 'ipv6' : 'ipv4'));
