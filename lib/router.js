export function normalizeRequest(request) {
  const url=new URL(request.url);
  if(url.pathname==='/api/router'){
    const endpoint=url.searchParams.get('endpoint');
    if(!endpoint||!/^\/(?:rides\/\d+(?:\/[a-z-]+)?|admin\/approve)(?:\?[a-zA-Z0-9_~%&=+.-]*)?$/.test(endpoint))return null;
    const target=new URL('/api'+endpoint,url.origin);
    return new Request(target,request);
  }
  return request;
}
