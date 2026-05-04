// Figma Plugin Sandbox Code - Figma to Elementor Exporter
/// <reference types="@figma/plugin-typings" />

interface ElementorStyle {
  fontSize?: number; fontFamily?: string; fontWeight?: string; lineHeight?: number | string; color?: string;
  backgroundColor?: string; padding?: { top: number; right: number; bottom: number; left: number }; gap?: number;
  flexDirection?: 'row' | 'column'; justifyContent?: string; alignItems?: string; display?: 'flex' | 'block';
  width?: number | string; height?: number | string; minWidth?: number | string; minHeight?: number | string;
  borderRadius?: number | string; borderWidth?: number; borderColor?: string; borderStyle?: 'solid';
  boxShadow?: string; backdropFilter?: string; backgroundGradient?: string;
}

interface ElementorWidget { id: string; elType: string; widgetType?: string; settings: Record<string, any>; elements?: ElementorWidget[]; isInner?: boolean; }
interface ParsedNode { id: string; name: string; type: string; styles: ElementorStyle; content?: string; children: ParsedNode[]; visible: boolean; needsCustomCss?: boolean; customClass?: string; }
interface ExportResult { elementorJson: ElementorWidget[]; customCss: string; assets: { filename: string; content: string }[]; }

function figmaColorToCss(color: RGB | RGBA, opacity?: number): string {
  const a = opacity ?? ('a' in color ? color.a : 1), r = Math.round(color.r*255), g = Math.round(color.g*255), b = Math.round(color.b*255);
  return a < 1 ? `rgba(${r},${g},${b},${a.toFixed(2)})` : `#${[r,g,b].map(n=>n.toString(16).padStart(2,'0')).join('')}`;
}

function extractFills(fills: readonly Paint[]): string|undefined {
  if (!fills.length) return undefined;
  const f = fills[0];
  if (f.type === 'SOLID' && f.color) return figmaColorToCss(f.color, f.opacity);
  if ((f.type === 'GRADIENT_LINEAR' || f.type === 'GRADIENT_RADIAL') && f.gradientStops)
    return `${f.type==='GRADIENT_LINEAR'?'linear':'radial'}-gradient(${f.gradientStops.map(s=>`${figmaColorToCss(s.color)} ${Math.round(s.position*100)}%`).join(', ')})`;
  return undefined;
}

const mapPrimaryAxisAlign = (a: any) => ({MIN:'flex-start',CENTER:'center',MAX:'flex-end',SPACE_BETWEEN:'space-between'} as any)[a]||'flex-start';
const mapCounterAxisAlign = (a: any) => ({MIN:'flex-start',CENTER:'center',MAX:'flex-end',BASELINE:'baseline',STRETCH:'stretch'} as any)[a]||'stretch';
const mapLayoutMode = (m: any) => m === 'HORIZONTAL' ? 'row' : 'column';
const mapFontWeight = (s: string) => ({Thin:'100','Extra Light':'200',Light:'300',Regular:'400',Medium:'500','Semi Bold':'600',Bold:'700','Extra Bold':'800',Black:'900'} as any)[s] || '400';

function parseFigmaNode(node: SceneNode): ParsedNode|null {
  if (!node.visible) return null;
  const styles: ElementorStyle = {}; let needsCustomCss = false;
  styles.width = Math.round(node.width); styles.height = Math.round(node.height);

  if ('layoutMode' in node && node.layoutMode !== 'NONE') {
    const fn = node as FrameNode;
    styles.display = 'flex'; styles.flexDirection = mapLayoutMode(fn.layoutMode);
    styles.justifyContent = mapPrimaryAxisAlign(fn.primaryAxisAlignItems);
    styles.alignItems = mapCounterAxisAlign(fn.counterAxisAlignItems);
    if (typeof fn.paddingTop === 'number') styles.padding = {top:fn.paddingTop,right:fn.paddingRight||0,bottom:fn.paddingBottom||0,left:fn.paddingLeft||0};
    if (fn.itemSpacing) styles.gap = fn.itemSpacing;
    if (fn.primaryAxisSizingMode === 'AUTO') styles.minWidth = 'fit-content';
    if (fn.counterAxisSizingMode === 'AUTO') styles[fn.layoutMode==='HORIZONTAL'?'minHeight':'minWidth'] = 'fit-content';
  }

  if ('fills' in node) {
    const fills = node.fills;
    if (fills && fills !== figma.mixed) {
      const fillArr = fills as readonly Paint[];
      if (fillArr.some(f => f.type === 'IMAGE')) { needsCustomCss = true; styles.backgroundGradient = 'image-fill'; }
      else {
        const bg = extractFills(fillArr);
        if (bg) styles.backgroundColor = bg;
        if (fillArr.length > 1 || fillArr.some(f => f.type.startsWith('GRADIENT'))) { needsCustomCss = true; styles.backgroundGradient = 'complex'; }
      }
    }
  }

  if ('strokes' in node && 'strokeWeight' in node) {
    const strokes = (node as any).strokes;
    const sw = (node as any).strokeWeight as number|undefined;
    if (strokes && strokes !== figma.mixed && sw && sw > 0) {
      const sc = extractFills(strokes as readonly Paint[]);
      if (sc) { styles.borderColor = sc; styles.borderWidth = sw; styles.borderStyle = 'solid'; }
    }
  }

  if ('cornerRadius' in node) {
    const cr = (node as any).cornerRadius as number|undefined;
    if (cr && cr > 0) styles.borderRadius = cr;
  }

  if ('effects' in node && node.effects && node.effects.length) {
    for (const e of node.effects) {
      if (e.type.includes('SHADOW')) { needsCustomCss = true; styles.boxShadow = 'shadow'; }
      if (e.type.includes('BLUR')) { needsCustomCss = true; styles.backdropFilter = 'blur'; }
    }
  }

  let content: string|undefined;
  if (node.type === 'TEXT') {
    const tn = node as TextNode; content = tn.characters;
    const fs = tn.getRangeFontSize(0,1); if (typeof fs === 'number') styles.fontSize = fs;
    const fn = tn.getRangeFontName(0,1);
    if (fn !== figma.mixed && typeof fn === 'object' && 'family' in fn) {
      styles.fontFamily = fn.family; if ('style' in fn) styles.fontWeight = mapFontWeight(fn.style);
    }
    const lh = tn.getRangeLineHeight(0,1);
    if (lh !== figma.mixed && lh.unit !== 'AUTO' && 'value' in lh) styles.lineHeight = lh.unit === 'PERCENT' ? `${lh.value}%` : lh.value;
    const tf = tn.fills;
    if (tf && tf !== figma.mixed) { const c = extractFills(tf as readonly Paint[]); if (c) styles.color = c; }
  }

  if (['VECTOR','BOOLEAN_OPERATION','STAR','LINE','ELLIPSE','POLYGON'].includes(node.type)) needsCustomCss = true;

  const children: ParsedNode[] = [];
  if ('children' in node) for (const c of node.children) { const p = parseFigmaNode(c); if (p) children.push(p); }
  return { id: node.id, name: node.name, type: node.type, styles, content, children, visible: true, needsCustomCss };
}

let cssCounter = 0;
const genClassName = () => `el-custom-${++cssCounter}`;

function convertToElementorJSON(node: ParsedNode): ElementorWidget {
  const w: ElementorWidget = { id: node.id, elType: 'container', settings: {} };
  if (node.styles.display === 'flex') {
    w.settings.flex_direction = node.styles.flexDirection || 'row';
    w.settings.justify_content = node.styles.justifyContent || 'flex-start';
    w.settings.align_items = node.styles.alignItems || 'stretch';
    w.settings.gap = node.styles.gap ? `${node.styles.gap}px` : '0px';
  }
  ['width','height'].forEach(k => { const v = (node.styles as any)[k]; if (v) w.settings[k] = typeof v === 'number' ? `${v}px` : v; });
  ['minWidth','minHeight'].forEach(k => { const v = (node.styles as any)[k]; if (v) w.settings[k==='minWidth'?'min_width':'min_height'] = typeof v === 'number' ? `${v}px` : v; });
  if (node.styles.padding) w.settings.padding = {top:`${node.styles.padding.top}px`,right:`${node.styles.padding.right}px`,bottom:`${node.styles.padding.bottom}px`,left:`${node.styles.padding.left}px`};
  if (node.styles.backgroundColor) { w.settings.background_background = 'classic'; w.settings.background_color = node.styles.backgroundColor; }
  if (node.styles.borderWidth) { w.settings.border_border = 'solid'; w.settings.border_width = `${node.styles.borderWidth}px`; if (node.styles.borderColor) w.settings.border_color = node.styles.borderColor; }
  if (node.styles.borderRadius) w.settings.border_radius = typeof node.styles.borderRadius === 'number' ? `${node.styles.borderRadius}px` : node.styles.borderRadius;

  if (node.type === 'TEXT') {
    const fs = node.styles.fontSize || 16;
    w.elType = 'widget'; w.widgetType = fs >= 24 ? 'heading' : 'text-editor';
    if (fs >= 24) { w.settings.title = node.content || ''; w.settings.size = fs >= 48 ? 'xxl' : fs >= 36 ? 'xl' : 'large'; }
    else w.settings.editor = node.content || '';
    if (node.styles.color) w.settings.text_color = node.styles.color;
    if (node.styles.fontFamily) { w.settings.typography_typography = 'custom'; w.settings.typography_font_family = node.styles.fontFamily; }
    if (node.styles.fontWeight) w.settings.typography_font_weight = node.styles.fontWeight;
  } else if (node.type === 'RECTANGLE' && node.styles.backgroundGradient === 'image-fill') {
    w.elType = 'widget'; w.widgetType = 'image'; w.settings.image_url = 'placeholder.svg';
  }
  if (node.needsCustomCss) { node.customClass = genClassName(); w.settings._css_classes = node.customClass; }
  if (node.children?.length) w.elements = node.children.map(convertToElementorJSON);
  return w;
}

function generateCustomCSS(node: ParsedNode): string {
  let css = '';
  if (node.customClass && node.needsCustomCss) {
    const rules: string[] = [];
    if (node.styles.backgroundGradient === 'image-fill') rules.push('background-size:cover;', 'background-position:center;');
    if (node.styles.boxShadow === 'shadow') rules.push('box-shadow:0 4px 6px rgba(0,0,0,0.1);');
    if (node.styles.backdropFilter === 'blur') rules.push('backdrop-filter:blur(10px);', '-webkit-backdrop-filter:blur(10px);');
    if (rules.length) css += `.elementor-element.${node.customClass}{${rules.join('')}}\n\n`;
  }
  node.children.forEach(c => { css += generateCustomCSS(c); });
  return css;
}

async function exportNodeAsSvg(node: SceneNode): Promise<string|null> {
  if (!['VECTOR','BOOLEAN_OPERATION','STAR','LINE','ELLIPSE','POLYGON'].includes(node.type)) return null;
  try { const svg = await node.exportAsync({ format: 'SVG_STRING' }); return svg as string; }
  catch { return null; }
}

async function collectSvgs(node: SceneNode): Promise<{filename:string;content:string}[]> {
  const assets: {filename:string;content:string}[] = [];
  if (['VECTOR','BOOLEAN_OPERATION','STAR','LINE','ELLIPSE','POLYGON'].includes(node.type)) {
    const svg = await exportNodeAsSvg(node);
    if (svg) assets.push({ filename: `${node.name.replace(/[^a-z0-9]/gi,'-').toLowerCase()}-${node.id.slice(0,8)}.svg`, content: svg });
  }
  if ('children' in node) for (const c of node.children) assets.push(...await collectSvgs(c));
  return assets;
}

async function exportToElementor() {
  const sel = figma.currentPage.selection;
  if (!sel.length) { figma.notify('Select at least one layer.', {error:true}); return; }
  const widgets: ElementorWidget[] = [], assets: {filename:string;content:string}[] = [];
  let css = '';
  for (let i = 0; i < sel.length; i++) {
    const p = parseFigmaNode(sel[i]);
    if (p) { widgets.push(convertToElementorJSON(p)); css += generateCustomCSS(p); assets.push(...await collectSvgs(sel[i])); }
    figma.ui.postMessage({ type: 'EXPORT_PROGRESS', progress: Math.round(((i+1)/sel.length)*100) });
  }
  figma.ui.postMessage({ type: 'EXPORT_COMPLETE', data: { elementorJson: widgets, customCss: css, assets } });
  figma.notify(`Exported ${widgets.length} widgets!`);
}

figma.ui.onmessage = async (msg) => { if (msg.type === 'EXPORT_TO_ELEMENTOR') await exportToElementor(); };
figma.showUI(__html__, { width: 350, height: 450 });
