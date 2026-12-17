const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const createElement = tag => ({ tag, children: [], append(...items) { this.children.push(...items); } });
const document = {createElement, createDocumentFragment: () => createElement('fragment')};
const window = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../public/nevaeh/presence.js'), 'utf8'), {
  document, window, HTMLElement: class {}, customElements: {get: () => undefined, define: () => {}}
});
const render = window.NevaehReplyText;
const route = '/dashboard/nevaeh/coding/sessions/1';
for (const status of ['candidate_prepared', 'awaiting_sandbox', 'evaluated_candidate', 'not_accepted']) {
  const node = createElement('p');
  render(node, {text: 'Experiment ready.', provider: 'native', status, brain_result: {coding_session_id: 1, experiment_path: route}});
  assert.equal(node.children[1].tag, 'a');
  assert.equal(node.children[1].href, route);
  assert.match(node.children[1].textContent, /Open experiment #1/);
}
for (const result of [
  {provider: 'native', status: 'candidate_prepared', brain_result: {coding_session_id: 1, experiment_path: '//evil.example'}},
  {provider: 'native', status: 'candidate_prepared', brain_result: {coding_session_id: 1, experiment_path: '/dashboard/nevaeh/coding/sessions/2'}},
  {provider: 'self_hosted_llm', status: 'candidate_prepared', brain_result: {coding_session_id: 1, experiment_path: route}},
  {provider: 'native', status: 'grounded', brain_result: {coding_session_id: 1, experiment_path: route}},
  {provider: 'native', status: 'candidate_prepared', brain_result: {coding_session_id: '1', experiment_path: route}},
  {provider: 'native', status: 'candidate_prepared'}
]) {
  const node = createElement('p');
  render(node, {...result, text: '<a href="javascript:bad()">Untrusted text</a>'});
  assert.equal(node.children.length, 0);
  assert.match(node.textContent, /javascript:bad/);
}
console.log('Native experiment links: valid receipts and unsafe URL rejection passed');
