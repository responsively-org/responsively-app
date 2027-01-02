const hasScheme = (address: string): boolean => /^[a-z][a-z\d+.-]*:\/\//i.test(address);

const isLocalAddress = (address: string): boolean => {
  try {
    const {hostname} = new URL(`http://${address}`);
    return /^(.+\.)?localhost$/.test(hostname) || ['127.0.0.1', '[::1]'].includes(hostname);
  } catch {
    return false;
  }
};

/**
 * Prepends https:// (http:// for localhost) to an address without a scheme.
 * Only the start and the host count: a path or query can contain another URL,
 * as in example.com/login?next=https://localhost:3000.
 */
export const addProtocol = (address: string): string => {
  if (hasScheme(address)) return address;
  return `${isLocalAddress(address) ? 'http' : 'https'}://${address}`;
};
