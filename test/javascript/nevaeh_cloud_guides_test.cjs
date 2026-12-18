// The renderer must only create links to fixed, native cloud destinations.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const window = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../public/nevaeh/presence.js'), 'utf8'), {
  window, HTMLElement: class {}, customElements: {get: () => undefined, define: () => {}},
  document: {createElement: tag => ({tag})}
});
function links(status, review_path, provider = 'native') {
  const nodes = [];
  window.NevaehReplyText({append: (...children) => nodes.push(...children)}, {
    text: 'Example', status, provider, brain_result: {review_path}
  });
  return nodes.filter(node => node.tag === 'a').map(node => node.href);
}
const destinations = {
  cloud_connect_guide: '/dashboard/infrastructure/cloud#cloud-connect',
  cloud_check_guide: '/dashboard/infrastructure/cloud#cloud-checks',
  cloud_tracking_guide: '/dashboard/infrastructure/cloud#cloud-provisioning-requests',
  cloud_setup_guide: '/dashboard/infrastructure/cloud/setup'
};
test('native guides expose only the corresponding authorized dashboard destination', () => {
  for (const [status, destination] of Object.entries(destinations)) {
    assert.deepEqual(links(status, destination), [destination]);
    assert.deepEqual(links(status, 'https://example.test/'), []);
    assert.deepEqual(links(status, destination + '?unexpected=true'), []);
    assert.deepEqual(links(status, destination, 'llm'), []);
  }
});
