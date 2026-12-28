// A browser-shaped HTTP client, small enough to read: it keeps cookies, parses the
// page, and follows a 303 the way a browser does after a form post. No JavaScript
// runs, so this drives the server-rendered flow, not a client-side app.
export function createBrowser(base) {
  const jar = new Map();
  const cookieHeader = () => [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');

  async function request(path, options = {}) {
    const res = await fetch(new URL(path, base), {
      redirect: 'manual',
      ...options,
      headers: { cookie: cookieHeader(), ...(options.headers ?? {}) },
    });
    const setCookie = res.headers.getSetCookie?.() ?? [];
    for (const raw of setCookie) {
      const [pair] = raw.split(';');
      const [k, ...v] = pair.split('=');
      jar.set(k.trim(), v.join('='));
    }
    const text = await res.text();
    return { status: res.status, headers: res.headers, text };
  }

  return {
    jar,
    async get(path) {
      return request(path);
    },
    async postForm(path, fields) {
      const res = await request(path, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(fields).toString(),
      });
      if (res.status === 303) {
        const location = res.headers.get('location');
        const followed = await request(location);
        return { ...followed, redirectedFrom: location, postStatus: 303 };
      }
      return res;
    },
    async postJson(path, payload, extraHeaders = {}) {
      const res = await request(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...extraHeaders },
        body: JSON.stringify(payload),
      });
      let body = null;
      try { body = JSON.parse(res.text); } catch { body = null; }
      return { ...res, body };
    },
  };
}

export function formToken(html) {
  const m = html.match(/name="token" value="([^"]+)"/);
  return m ? m[1] : null;
}
