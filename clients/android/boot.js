// SPDX-License-Identifier: GPL-3.0-only
// The one line below takes the place of a 288-byte script that the upstream package runs at the start of every document,
// so it must stay within 288 bytes (tools/build-android checks). A page that is not http(s) (blank, or the browser's own
// error page) is left alone and stays covered. No filter = the page is stopped and emptied, and the app shows a message.
(w=>{if(top!=w||origin=='null')return;let g=w.GuardianTubeApp,e;try{w.eval(trustedTypes.createPolicy('gt',{createScript:s=>s}).createScript(g.script()))}catch(x){e=''+x}w.guardianTube&&guardianTube.settings?g.running(e):(stop(),document.documentElement.remove(),g.failed(e))})(window)
