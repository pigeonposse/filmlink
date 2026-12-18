/**
 * shape-json.ts — makes a model's JSON answer match the shape the prompt asked for.
 *
 * Different models answer the same schema slightly differently: a list comes back as one string, a number as text, a missing field is left out. The documents built from
 * the answer expect exactly the shape in the prompt (`x.forEach` on a list, `x.length` on a string), so a model that is perfectly right in substance still breaks the PDF.
 * The prompt already contains the schema; this reads it (the same reader the audit harness uses), and bends the answer to it: lists are lists, text is text, numbers are
 * numbers, and a missing field gets an empty value of its kind. Content is never invented and never dropped; only the container changes. If anything is unclear the
 * answer is returned untouched.
 */
import { synthFromSchema } from './ai-mock';
import { parseJSON } from '@/lib/utils/parse-json';

type J = unknown;
const isObj = (x: J): x is Record<string, J> => !!x && typeof x === 'object' && !Array.isArray(x);

function listFrom(v: J): J[] {
  if (Array.isArray(v)) return v;
  if (v == null || v === '') return [];
  if (typeof v === 'string') return v.split(/\n+|(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÑ¿¡])|\s*[•·]\s+|\s*;\s+/).map(s => s.replace(/^\s*[-*•\d.)]+\s*/, '').trim()).filter(Boolean);
  if (isObj(v)) return Object.values(v);
  return [v];
}
const textFrom = (v: J): string => v == null ? '' : typeof v === 'string' ? v : Array.isArray(v) ? v.map(textFrom).filter(Boolean).join('\n') : isObj(v) ? Object.values(v).map(textFrom).filter(Boolean).join('\n') : String(v);

function coerce(v: J, t: J): J {
  if (Array.isArray(t)) {
    const item = t[0], list = listFrom(v);
    return item === undefined ? list : list.map(x => coerce(x, item));
  }
  if (isObj(t)) {
    const src = isObj(v) ? v : {}, out: Record<string, J> = { ...src };
    for (const k of Object.keys(t)) out[k] = coerce(src[k], t[k]);
    return out;
  }
  if (typeof t === 'string')  return textFrom(v);
  if (typeof t === 'number')  { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; }
  if (typeof t === 'boolean') return typeof v === 'boolean' ? v : /^(true|sí|si|yes)$/i.test(String(v ?? ''));
  return v;
}

/** the model's answer, bent to the schema of the prompt; the original text when the prompt asks for no JSON or the answer is not JSON */
export function shapeJson(prompt: string, answer: string): string {
  try {
    if (!/json/i.test(prompt) || !/[{[]/.test(prompt)) return answer;
    const template = JSON.parse(synthFromSchema(prompt)) as J;
    if (isObj(template) && template.audit_mock) return answer;
    const parsed = parseJSON<J>(answer);
    if (parsed == null || (typeof parsed !== 'object')) return answer;
    if (Array.isArray(template) !== Array.isArray(parsed)) return answer;
    return JSON.stringify(coerce(parsed, template));
  } catch { return answer; }
}
