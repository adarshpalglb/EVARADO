export interface ProjectFile {
  path: string;
  content: string;
  language: 'html' | 'css' | 'javascript' | 'json' | 'markdown' | 'typescript' | 'text';
}

export interface WebProject {
  title: string;
  files: ProjectFile[];
  /** Single self-contained HTML runnable directly in a sandboxed iframe */
  entryHtml: string;
}

export function inferLanguage(path: string): ProjectFile['language'] {
  const lower = path.toLowerCase();
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) return 'javascript';
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return 'typescript';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.md')) return 'markdown';
  return 'text';
}

function dedent(raw: string): string {
  const trimmed = raw.replace(/^\r?\n/, '').replace(/\s+$/, '');
  const lines = trimmed.split(/\r?\n/);
  const indents = lines
    .filter((l) => l.trim().length > 0)
    .map((l) => {
      const m = l.match(/^[ \t]*/);
      return m ? m[0].length : 0;
    });
  const minIndent = indents.length > 0 ? Math.min(...indents) : 0;
  if (minIndent <= 0) return trimmed;
  return lines.map((l) => l.slice(minIndent)).join('\n');
}

export function extractHtmlTitle(html: string, fallback = 'EVARADO Website'): string {
  const m = html.match(/<title[^>]*>([^<]{1,80})<\/title>/i);
  if (m && m[1].trim()) return m[1].trim();
  const h1 = html.match(/<h1[^>]*>([\s\S]{1,80}?)<\/h1>/i);
  if (h1) {
    const clean = h1[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    if (clean) return clean.slice(0, 60);
  }
  return fallback;
}

/**
 * Splits a self-contained HTML5 document into clean, AI Studio-style browsable project files:
 * `index.html`, `styles.css`, `app.js`, and `README.md`.
 */
export function splitHtmlIntoFiles(rawHtml: string, fallbackTitle = 'EVARADO Website'): ProjectFile[] {
  const title = extractHtmlTitle(rawHtml, fallbackTitle);
  const styles: string[] = [];
  const scripts: string[] = [];
  const preservedScriptTags: string[] = [];

  // Step 1: Temporarily pull ALL <script> blocks out FIRST so regex for <style>
  // never touches HTML/CSS strings inside JavaScript template literals.
  let indexHtml = rawHtml.replace(
    /<script(?:\s+([^>]*))?>([\s\S]*?)<\/script>/gi,
    (match, attrs: string = '', js: string = '') => {
      if (/\bsrc\s*=/i.test(attrs) || /\btype\s*=\s*["']application\/(?:ld\+)?json["']/i.test(attrs)) {
        const idx = preservedScriptTags.length;
        preservedScriptTags.push(match);
        return `<!-- __CHK_EXT_SCRIPT_${idx}__ -->`;
      }
      const clean = dedent(js);
      if (clean.trim()) scripts.push(clean);
      return scripts.length === 1 ? '<!-- SCRIPT_PLACEHOLDER -->' : '';
    }
  );

  // Step 2: Now safely extract <style> blocks (guaranteed outside <script>)
  indexHtml = indexHtml.replace(/<style(?:\s+[^>]*)?>([\s\S]*?)<\/style>/gi, (_match, css: string) => {
    const clean = dedent(css);
    if (clean.trim()) styles.push(clean);
    return styles.length === 1 ? '<!-- STYLE_PLACEHOLDER -->' : '';
  });

  // Step 3: Restore external / JSON-LD script tags verbatim
  indexHtml = indexHtml.replace(/<!-- __CHK_EXT_SCRIPT_(\d+)__ -->/g, (_m, idxStr: string) => {
    return preservedScriptTags[Number(idxStr)] || '';
  });

  if (styles.length > 0) {
    indexHtml = indexHtml.replace(
      '<!-- STYLE_PLACEHOLDER -->',
      () => '  <link rel="stylesheet" href="./styles.css" />'
    );
  } else {
    indexHtml = indexHtml.replace('<!-- STYLE_PLACEHOLDER -->', '');
  }

  if (scripts.length > 0) {
    // Remove placeholder from its original spot if inside <head>, and place defer script cleanly before </body>
    const hadPlaceholderInHead = /<head[^>]*>[\s\S]*<!-- SCRIPT_PLACEHOLDER -->[\s\S]*<\/head>/i.test(indexHtml);
    if (hadPlaceholderInHead && /<\/body>/i.test(indexHtml)) {
      indexHtml = indexHtml.replace('<!-- SCRIPT_PLACEHOLDER -->', '');
      indexHtml = indexHtml.replace(/<\/body>/i, () => '  <script src="./app.js" defer></script>\n</body>');
    } else {
      indexHtml = indexHtml.replace(
        '<!-- SCRIPT_PLACEHOLDER -->',
        () => '  <script src="./app.js" defer></script>'
      );
    }
  } else {
    indexHtml = indexHtml.replace('<!-- SCRIPT_PLACEHOLDER -->', '');
  }

  // Collapse excess blank lines created after extracting blocks
  indexHtml = indexHtml.replace(/\n{3,}/g, '\n\n').trim() + '\n';

  const files: ProjectFile[] = [
    { path: 'index.html', content: indexHtml, language: 'html' },
  ];

  if (styles.length > 0) {
    files.push({
      path: 'styles.css',
      content: styles.join('\n\n') + '\n',
      language: 'css',
    });
  }

  if (scripts.length > 0) {
    files.push({
      path: 'app.js',
      content: scripts.join('\n\n') + '\n',
      language: 'javascript',
    });
  }

  const fileListMd = files.map((f) => `- \`${f.path}\` — ${describeFile(f.path)}`).join('\n');
  files.push({
    path: 'README.md',
    content: [
      `# ${title}`,
      '',
      'Built with **EVARADO Studio**.',
      '',
      '## Project Files',
      fileListMd,
      '',
      '## Run Locally',
      '1. Download the `.zip` folder (or standalone `.html` file).',
      '2. Extract the files and open `index.html` in any modern browser.',
      '',
    ].join('\n'),
    language: 'markdown',
  });

  return files;
}

function describeFile(path: string): string {
  if (path === 'index.html') return 'Page layout, sections & semantic HTML markup';
  if (path === 'styles.css') return 'Theme colors, typography, responsive layout & animations';
  if (path === 'app.js') return 'Interactive features, state & dynamic UI logic';
  if (path === 'README.md') return 'Project overview & quick-start guide';
  return 'Source file';
}

/**
 * Re-bundles edited multi-file project (`index.html`, `styles.css`, `app.js`)
 * back into one self-contained HTML5 string for live preview iframe & hosting.
 */
export function bundleFilesToHtml(files: ProjectFile[], fallbackTitle = 'EVARADO Website'): string {
  const indexFile =
    files.find((f) => f.path.toLowerCase() === 'index.html') ||
    files.find((f) => f.language === 'html');

  if (!indexFile) {
    const css = files
      .filter((f) => f.language === 'css')
      .map((f) => f.content)
      .join('\n\n');
    const js = files
      .filter((f) => f.language === 'javascript')
      .map((f) => f.content)
      .join('\n\n');
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtmlAttr(fallbackTitle)}</title><style>${css}</style></head><body><script>${js}</script></body></html>`;
  }

  let html = indexFile.content;

  // Replace local stylesheet links with inline <style> blocks (using callback to prevent $ expansion)
  const cssFiles = files.filter((f) => f.language === 'css');
  const injectedCss = new Set<string>();
  html = html.replace(
    /<link\s+[^>]*href=["'](?:\.\/)?([^"']+\.css)["'][^>]*\/?>/gi,
    (match, href: string) => {
      const target = cssFiles.find((f) => f.path.toLowerCase() === href.toLowerCase());
      if (!target) return match;
      injectedCss.add(target.path);
      return `<style>\n${target.content}\n</style>`;
    }
  );
  const leftoverCss = cssFiles.filter((f) => !injectedCss.has(f.path));
  if (leftoverCss.length > 0) {
    const block = `<style>\n${leftoverCss.map((f) => f.content).join('\n\n')}\n</style>\n`;
    if (/<\/head>/i.test(html)) {
      html = html.replace(/<\/head>/i, () => `${block}</head>`);
    } else {
      html = `${block}${html}`;
    }
  }

  // Extract local script references so they always execute AFTER body DOM is parsed
  const jsFiles = files.filter((f) => f.language === 'javascript');
  const orderedJs: string[] = [];
  const injectedJs = new Set<string>();
  html = html.replace(
    /<script\s+[^>]*src=["'](?:\.\/)?([^"']+\.js)["'][^>]*><\/script>/gi,
    (match, src: string) => {
      const target = jsFiles.find((f) => f.path.toLowerCase() === src.toLowerCase());
      if (!target) return match;
      if (!injectedJs.has(target.path)) {
        injectedJs.add(target.path);
        orderedJs.push(target.content);
      }
      return '';
    }
  );
  for (const f of jsFiles) {
    if (!injectedJs.has(f.path)) orderedJs.push(f.content);
  }
  if (orderedJs.length > 0) {
    const safeJs = orderedJs.join('\n\n').replace(/<\/script/gi, '<\\/script');
    const block = `<script>\n${safeJs}\n</script>\n`;
    if (/<\/body>/i.test(html)) {
      html = html.replace(/<\/body>/i, () => `${block}</body>`);
    } else if (/<\/html>/i.test(html)) {
      html = html.replace(/<\/html>/i, () => `${block}</html>`);
    } else {
      html = `${html}\n${block}`;
    }
  }

  return ensureFullHtmlDocument(html, fallbackTitle);
}

function ensureFullHtmlDocument(raw: string, fallbackTitle = 'EVARADO Website'): string {
  let html = raw.trim();
  if (!html) return '';
  if (!/<!doctype\s+html/i.test(html)) {
    if (!/<html[\s>]/i.test(html)) {
      return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtmlAttr(fallbackTitle)}</title></head><body>${html}</body></html>`;
    }
    html = `<!doctype html>\n${html}`;
  }
  if (!/<\/body>/i.test(html)) {
    if (/<\/html>/i.test(html)) {
      html = html.replace(/<\/html>/i, () => '</body></html>');
    } else {
      html += '\n</body></html>';
    }
  } else if (!/<\/html>/i.test(html)) {
    html += '\n</html>';
  }
  return html;
}

/**
 * Injects a lightweight compatibility shim ONLY into the sandboxed preview iframe srcDoc
 * (never into the user's clean editable source files):
 * 1. In-memory localStorage/sessionStorage polyfill so opaque-origin sandbox NEVER throws SecurityError and crashes app.js!
 * 2. Safe history.pushState/replaceState & document.cookie guards.
 * 3. Auto-reveal sweep so IntersectionObserver / scroll-reveal sections NEVER stay stuck invisible (opacity: 0).
 * 4. Smooth in-page #anchor scrolling so nav links scroll inside the landing page instead of resetting srcDoc.
 */
export function injectPreviewRuntimeShim(rawHtml: string, fallbackTitle = 'EVARADO Website'): string {
  const html = ensureFullHtmlDocument(rawHtml, fallbackTitle);
  if (html.includes('data-chanakya-shim="1"')) return html;
  const shim = `<script data-chanakya-shim="1">
(function(){
  // 1. Safe in-memory Storage polyfill for sandboxed opaque origins
  function makeMemStorage(){
    var d={};
    return {
      getItem:function(k){k=String(k);return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null;},
      setItem:function(k,v){d[String(k)]=String(v);},
      removeItem:function(k){delete d[String(k)];},
      clear:function(){d={};},
      key:function(i){var keys=Object.keys(d);return keys[i]||null;},
      get length(){return Object.keys(d).length;}
    };
  }
  ['localStorage','sessionStorage'].forEach(function(name){
    try {
      var s = window[name];
      s.setItem('__chk_t','1');
      s.removeItem('__chk_t');
    } catch(_e) {
      try {
        Object.defineProperty(window, name, { value: makeMemStorage(), configurable: true });
      } catch(_e2) {}
    }
  });
  // 2. Safe history API guard (throws SecurityError on opaque null origin)
  try {
    var origPush = history.pushState.bind(history);
    var origReplace = history.replaceState.bind(history);
    history.pushState = function(){ try { return origPush.apply(history, arguments); } catch(_e){} };
    history.replaceState = function(){ try { return origReplace.apply(history, arguments); } catch(_e){} };
  } catch(_e) {}
  // 3. Safe anchor navigation inside srcDoc preview
  document.addEventListener('click', function(ev){
    var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
    if (!a) return;
    var href = a.getAttribute('href') || '';
    if (href === '#') { ev.preventDefault(); return; }
    if (href.charAt(0) === '#') {
      var target = document.getElementById(href.slice(1)) || document.querySelector('[name="' + href.slice(1).replace(/"/g,'') + '"]');
      if (target) {
        ev.preventDefault();
        try { target.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch(_e){ target.scrollIntoView(); }
      }
    }
  }, true);
  // 4. Prevent accidental full-page reload on local forms without action URL
  document.addEventListener('submit', function(ev){
    var form = ev.target;
    if (!form || form.tagName !== 'FORM') return;
    var action = (form.getAttribute('action') || '').trim();
    if (!action || action === '#' || /^javascript:/i.test(action)) {
      if (!ev.defaultPrevented && !/^https?:\/\//i.test(action)) {
        ev.preventDefault();
      }
    }
  }, false);
  // 5. Auto-reveal safety sweep so no landing page section gets stuck at opacity: 0
  function forceRevealStuckSections(){
    var selectors = 'section, main, header, footer, article, [data-reveal], [data-aos], .reveal, .fade-in, .fade-up, .animate-on-scroll, .scroll-reveal, .hidden-initially';
    var nodes;
    try { nodes = document.querySelectorAll(selectors); } catch(_e){ return; }
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.getAttribute('aria-hidden') === 'true') continue;
      if (el.classList && (el.classList.contains('modal') || el.classList.contains('drawer') || el.classList.contains('overlay') || el.classList.contains('toast'))) continue;
      var cs;
      try { cs = window.getComputedStyle(el); } catch(_e){ continue; }
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (parseFloat(cs.opacity) < 0.05) {
        el.style.opacity = '1';
        if (cs.transform && cs.transform !== 'none') {
          el.style.transform = 'none';
        }
        if (el.classList) {
          el.classList.add('visible', 'is-visible', 'active', 'in-view', 'show', 'revealed');
        }
      }
    }
  }
  // 6. Clean fallback if AI ever emitted an external broken image URL
  document.addEventListener('error', function(ev){
    var t = ev.target;
    if (t && t.tagName === 'IMG' && !t.dataset.chkFb) {
      t.dataset.chkFb = '1';
      t.style.background = 'linear-gradient(135deg, rgba(148,163,184,0.22), rgba(100,116,139,0.12))';
      t.style.minHeight = t.style.minHeight || '120px';
      t.style.objectFit = 'cover';
      t.removeAttribute('src');
    }
  }, true);
  window.addEventListener('DOMContentLoaded', function(){
    setTimeout(forceRevealStuckSections, 250);
    setTimeout(forceRevealStuckSections, 1200);
  });
  window.addEventListener('load', function(){
    setTimeout(forceRevealStuckSections, 350);
  });
  window.addEventListener('scroll', function(){
    if (!window.__chkRevT) {
      window.__chkRevT = setTimeout(function(){ window.__chkRevT = null; forceRevealStuckSections(); }, 220);
    }
  }, { passive: true });
})();
</script>`;
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, (m) => `${m}\n${shim}`);
  }
  return `${shim}\n${html}`;
}

function escapeHtmlAttr(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function createWebProjectFromHtml(rawHtml: string, fallbackTitle = 'EVARADO Website'): WebProject {
  const title = extractHtmlTitle(rawHtml, fallbackTitle);
  const files = splitHtmlIntoFiles(rawHtml, title);
  return {
    title,
    files,
    entryHtml: rawHtml,
  };
}

/**
 * Parses an assistant chat message and returns a live-previewable WebProject
 * if it contains a complete HTML document (or HTML + optional CSS/JS blocks).
 */
export function extractWebProjectFromMessage(text: string): WebProject | null {
  if (!text || text.length < 180) return null;

  const codeBlockRegex = /```([a-zA-Z0-9_-]*)\s*\r?\n([\s\S]*?)```/g;
  const blocks: Array<{ lang: string; content: string }> = [];
  let match: RegExpExecArray | null;
  while ((match = codeBlockRegex.exec(text)) !== null) {
    blocks.push({
      lang: (match[1] || '').toLowerCase(),
      content: match[2],
    });
  }

  // Case 1: Explicit HTML document block (<!doctype html> or <html>)
  const htmlDocBlock = blocks.find(
    (b) =>
      (b.lang === 'html' || b.lang === 'htm' || b.lang === 'xml' || b.lang === '') &&
      /(<!doctype\s+html|<html[\s>])/i.test(b.content) &&
      /<body[\s>]/i.test(b.content)
  );

  if (htmlDocBlock) {
    const startIdx = htmlDocBlock.content.search(/<!doctype\s+html|<html[\s>]/i);
    const rawSnippet =
      startIdx >= 0 ? htmlDocBlock.content.slice(startIdx).trim() : htmlDocBlock.content.trim();
    const cleanHtml = ensureFullHtmlDocument(rawSnippet);
    const project = createWebProjectFromHtml(cleanHtml);

    // If the message also provided separate css/js blocks referenced by index.html, merge them!
    const extraCss = blocks
      .filter((b) => b.lang === 'css' && b.content.trim().length > 10)
      .map((b) => b.content.trim())
      .join('\n\n');
    const extraJs = blocks
      .filter((b) => (b.lang === 'js' || b.lang === 'javascript') && b.content.trim().length > 10)
      .map((b) => b.content.trim())
      .join('\n\n');

    if (extraCss && !project.files.some((f) => f.path === 'styles.css')) {
      project.files.splice(1, 0, { path: 'styles.css', content: extraCss + '\n', language: 'css' });
      project.entryHtml = bundleFilesToHtml(project.files, project.title);
    }
    if (extraJs && !project.files.some((f) => f.path === 'app.js')) {
      project.files.splice(Math.min(2, project.files.length - 1), 0, {
        path: 'app.js',
        content: extraJs + '\n',
        language: 'javascript',
      });
      project.entryHtml = bundleFilesToHtml(project.files, project.title);
    }

    return project;
  }

  // Case 2: Bare HTML document without triple backticks
  const bareStart = text.search(/<!doctype\s+html/i);
  if (bareStart >= 0) {
    const bareEnd = text.search(/<\/html>/i);
    if (bareEnd > bareStart) {
      const cleanHtml = text.slice(bareStart, bareEnd + 7).trim();
      return createWebProjectFromHtml(cleanHtml);
    }
  }

  return null;
}

/**
 * Strips the huge raw HTML code block from an assistant chat message so that the
 * sleek inline Live Preview + Code Explorer studio takes center stage without duplication.
 */
export function stripWebDocCodeBlockForChat(text: string): string {
  let cleaned = text.replace(/```(?:html|htm|xml)?\s*\r?\n([\s\S]*?)```/gi, (full, inner: string) => {
    if (/(<!doctype\s+html|<html[\s>])/i.test(inner) && /<\/(?:html|body)>/i.test(inner)) {
      return '';
    }
    return full;
  });
  // Also strip bare <!doctype html>...</html> if un-fenced
  cleaned = cleaned.replace(/<!doctype\s+html[\s\S]*?<\/html>/i, '');
  // Clean up redundant headings left empty right above where the code block sat
  cleaned = cleaned.replace(/###\s*Code\s*\n+(?=###|\n*$)/gi, '');
  cleaned = cleaned.replace(/\n{3,}/g, '\n\n').trim();
  return cleaned;
}

/**
 * Contextual one-tap feature ideas to continue improving any generated website.
 */
export function getQuickFeatureSuggestions(html: string): string[] {
  const lower = html.toLowerCase();
  const ideas: string[] = [];
  if (!lower.includes('toggle') && !lower.includes('data-theme') && !lower.includes('dark-mode')) {
    ideas.push('Add dark / light theme toggle');
  }
  if (!lower.includes('localstorage')) {
    ideas.push('Save user data in localStorage');
  }
  if (!lower.includes('pricing') && !lower.includes('plan')) {
    ideas.push('Add pricing section with cards');
  }
  if (!lower.includes('<form') && !lower.includes('contact')) {
    ideas.push('Add working contact form & toast');
  }
  if (!lower.includes('faq') && !lower.includes('accordion')) {
    ideas.push('Add interactive FAQ accordion');
  }
  if (!lower.includes('@keyframes') && !lower.includes('reveal')) {
    ideas.push('Add smooth scroll & hover animations');
  }
  if (!lower.includes('testimonial') && !lower.includes('review')) {
    ideas.push('Add customer testimonials section');
  }
  ideas.push('Make mobile menu & layout extra polished');
  return ideas.slice(0, 5);
}

// ---- Zero-dependency CRC32 ZIP builder (Store mode, works 100% offline) ----
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function buildZipBlob(files: ProjectFile[]): Blob {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.path);
    const dataBytes = encoder.encode(file.content);
    const checksum = crc32(dataBytes);

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const ldv = new DataView(localHeader.buffer);
    ldv.setUint32(0, 0x04034b50, true); // Signature
    ldv.setUint16(4, 20, true); // Version needed
    ldv.setUint16(6, 0, true); // Flags
    ldv.setUint16(8, 0, true); // Compression: store
    ldv.setUint16(10, 0, true); // Mod time
    ldv.setUint16(12, 0, true); // Mod date
    ldv.setUint32(14, checksum, true);
    ldv.setUint32(18, dataBytes.length, true);
    ldv.setUint32(22, dataBytes.length, true);
    ldv.setUint16(26, nameBytes.length, true);
    ldv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cdv = new DataView(centralHeader.buffer);
    cdv.setUint32(0, 0x02014b50, true); // Signature
    cdv.setUint16(4, 20, true); // Version made by
    cdv.setUint16(6, 20, true); // Version needed
    cdv.setUint16(8, 0, true);
    cdv.setUint16(10, 0, true);
    cdv.setUint16(12, 0, true);
    cdv.setUint16(14, 0, true);
    cdv.setUint32(16, checksum, true);
    cdv.setUint32(20, dataBytes.length, true);
    cdv.setUint32(24, dataBytes.length, true);
    cdv.setUint16(28, nameBytes.length, true);
    cdv.setUint16(30, 0, true);
    cdv.setUint16(32, 0, true);
    cdv.setUint16(34, 0, true);
    cdv.setUint16(36, 0, true);
    cdv.setUint32(38, 0, true);
    cdv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, dataBytes);
    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((acc, p) => acc + p.length, 0);
  const eocd = new Uint8Array(22);
  const edv = new DataView(eocd.buffer);
  edv.setUint32(0, 0x06054b50, true); // End of central directory signature
  edv.setUint16(4, 0, true);
  edv.setUint16(6, 0, true);
  edv.setUint16(8, files.length, true);
  edv.setUint16(10, files.length, true);
  edv.setUint32(12, centralSize, true);
  edv.setUint32(16, offset, true);
  edv.setUint16(20, 0, true);

  const blobParts: BlobPart[] = [...localParts, ...centralParts, eocd].map(
    (u) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer
  );
  return new Blob(blobParts, { type: 'application/zip' });
}

export function triggerFileDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
