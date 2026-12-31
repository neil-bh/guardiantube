// SPDX-License-Identifier: GPL-3.0-only
// The one line below takes the place of a 288-byte script that the upstream package runs at the start of every document,
// so it must stay within 288 bytes (tools/build-android checks). A page that is not http(s) (blank, or the browser's own
// error page) is left alone and stays covered. No filter = the page is stopped and emptied, and the app shows a message.
// A page that is not YouTube's gets no GuardianTubeApp ("Sign in with your remote" opens one): back to where it came from.
// Never to a fixed address: if YouTube itself sends the app elsewhere, that would go round for ever.
// origin[5]: a page without an address has the origin 'null', which is shorter.
if(top==self&&origin[5]){let g=self.GuardianTubeApp,e;try{self.eval(trustedTypes.createPolicy('gt',{createScript:s=>s}).createScript(g.script()))}catch(x){e=''+x}self.guardianTube?.settings?g.running(e):(stop(),document.documentElement.remove(),g?g.failed(e):history.back())}
