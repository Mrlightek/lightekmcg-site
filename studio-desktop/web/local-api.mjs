export async function requestStudio(path,body,caps,fetcher=fetch) {
    const endpoint='/api/'+path.split('?')[0];
    const generation=endpoint==='/api/lii/generate';
    const controller=new AbortController();
    // Keep the browser deadline longer than the configured server worker deadline.
    const timeout=generation ? ((Number(caps.liiTimeoutSeconds)||3600)+120)*1000 : 0;
    const timer=timeout?setTimeout(()=>controller.abort(),timeout):null;
    const failure=(message,detail)=>Object.assign(new Error(message),{detail:endpoint+' · '+detail});
    try {
      const result=await fetcher('/api/'+path,{method:'POST',headers:{'X-Studio-Token':caps.token},body,signal:controller.signal});
      const content=result.headers.get('content-type')||'';
      if(!result.ok) {
        let problem=null;
        if(content.includes('application/json'))try{problem=await result.json();}catch{}
        const message=problem?.error||([408,504].includes(result.status)
          ?'Local Studio request timed out. The worker may still be active; check the log before retrying.'
          :'Local Studio returned an unexpected response. Check the local server and try again.');
        throw failure(message, 'HTTP '+result.status+' · '+(content.split(';')[0]||'unknown content type')+(typeof problem?.code==='string'?' · '+problem.code:''));
      }
      if(generation||endpoint.startsWith('/api/lii/')) {
        if(!content.includes('application/json'))throw failure('Local image service returned a non-JSON response. Reload Studio and check the local server.', 'HTTP '+result.status+' · '+(content.split(';')[0]||'unknown content type'));
        // Read and validate while the generation deadline is still active.
        let payload;
        try{payload=await result.json();}catch{throw failure('Local image service returned incomplete or invalid JSON. No result was accepted.', 'HTTP '+result.status+' · invalid JSON');}
        return {json:async()=>payload};
      }
      return result;
    } catch(error) {
      if(error.detail)throw error;
      const timedOut=controller.signal.aborted||/timed? ?out|timeout/i.test(error.message||'');
      throw failure(timedOut?'Local CPU generation exceeded the client deadline. Check whether the worker has stopped before retrying.':'The local Studio connection was interrupted. Check the server before retrying.',error.name||'connection error');
    } finally {if(timer)clearTimeout(timer);}
  }
