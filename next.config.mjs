const security=[{key:'X-Content-Type-Options',value:'nosniff'},{key:'X-Frame-Options',value:'DENY'},{key:'Referrer-Policy',value:'strict-origin-when-cross-origin'}];
const noCache=[{key:'Cache-Control',value:'no-store, no-cache, must-revalidate, max-age=0'},{key:'Pragma',value:'no-cache'},{key:'Expires',value:'0'}];
export default {output:'standalone',poweredByHeader:false,async headers(){return [{source:'/:path*',headers:security},{source:'/',headers:noCache},{source:'/api/:path*',headers:noCache}]}};
