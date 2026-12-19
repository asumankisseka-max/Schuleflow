import serverless from 'serverless-http';
import app from '../../server';

const expressHandler = serverless(app);

const FUNCTION_PREFIX = '/.netlify/functions/api';

// Netlify may hand us either the original path (/api/v1/...) or the rewritten
// function path (/.netlify/functions/api/v1/...). Normalise to /api/... for Express.
export const handler = async (event: any, context: any) => {
  let path: string = event.path || '/';
  if (path.startsWith(FUNCTION_PREFIX)) {
    path = '/api' + path.slice(FUNCTION_PREFIX.length);
  } else if (!path.startsWith('/api')) {
    path = '/api' + (path.startsWith('/') ? path : `/${path}`);
  }
  return expressHandler({ ...event, path }, context);
};
