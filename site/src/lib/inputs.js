// Input factories shared by tool definitions (a tool may still write the object out by hand).
export const N = (id, label, value, o = {}) => ({ id, label, type: 'number', value, ...o });
export const I = (id, label, value, o = {}) => ({ id, label, type: 'int', value, ...o });
export const T = (id, label, value, o = {}) => ({ id, label, type: 'text', value, required: true, ...o });
export const TA = (id, label, value, o = {}) => ({ id, label, type: 'textarea', value, required: true, ...o });
export const C = (id, label, value = false, o = {}) => ({ id, label, type: 'checkbox', value, ...o });
/** `options` is ['a', 'b'] or [['value', 'Label'], ...]; the first option is the default unless `value` is given. */
export const S = (id, label, options, value) => ({ id, label, type: 'select', options, value: value ?? [options[0]].flat()[0] });
