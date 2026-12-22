export interface PermissionRequestDetails {
  requestingUrl?: string;
  securityOrigin?: string;
}

const FILE_ORIGIN = 'file://';

/**
 * Origin of the frame asking for a permission, which for an iframe is not the
 * origin of the page embedding it. Returns null when the frame has no origin a
 * decision could be stored against (about:, data:, missing details).
 */
export const getRequestingOrigin = (details: PermissionRequestDetails): string | null => {
  try {
    // Only media requests carry securityOrigin. It is preferred because it also
    // identifies srcdoc and about:blank frames, whose URL doesn't.
    const url = new URL(details.securityOrigin || details.requestingUrl || '');
    // Local pages have an opaque origin, but previewing them is a core use case.
    if (url.protocol === 'file:') {
      return FILE_ORIGIN;
    }
    return url.origin === 'null' ? null : url.origin;
  } catch {
    return null;
  }
};
