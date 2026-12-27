const $ = (id) => document.getElementById(id);
let appConfig = { appName: 'Our store', partnerName: 'Partner store' };

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function productCard(product, local) {
  const price = Number(product.price).toFixed(2);
  return `<article class="product-card">
    <div class="card-top"><span class="source-dot ${local ? 'dot-local' : 'dot-external'}"></span>
      <span class="card-source">${local ? 'OUR CATALOG' : escapeHtml(appConfig.partnerName.toUpperCase())}</span>
      <span class="product-id">#${escapeHtml(product.id)}</span></div>
    <h3>${escapeHtml(product.name)}</h3>
    <p class="description">${escapeHtml(product.description || 'No description provided.')}</p>
    <div class="card-bottom"><strong>€${price}</strong>
      ${local ? `<div class="card-actions">
        <button class="text-button" data-edit="${product.id}">Edit</button>
        <button class="text-button danger" data-delete="${product.id}">Delete</button>
      </div>` : '<span class="read-only">Read only</span>'}
    </div>
  </article>`;
}

async function loadConfig() {
  try {
    appConfig = await (await fetch('/api/config')).json();
    $('app-title').textContent = appConfig.appName;
    $('local-heading').textContent = `${appConfig.appName} products`;
    $('external-heading').textContent = `${appConfig.partnerName} products`;
  } catch {}
}

async function loadLocal() {
  const container = $('local-products');
  try {
    const response = await fetch('/api/products');
    if (!response.ok) throw new Error('Could not load products');
    const products = await response.json();
    $('local-count').textContent = `${products.length} items`;
    container.innerHTML = products.length
      ? products.map(p => productCard(p, true)).join('')
      : '<p class="empty">No local products yet. Add the first one above.</p>';
  } catch {
    container.innerHTML = '<p class="error">Local products could not be loaded. Check the application database.</p>';
  }
}

async function loadExternal() {
  const container = $('external-products');
  const message = $('partner-message');
  $('connection').textContent = 'Checking partner…';
  $('connection').className = 'status';
  try {
    const response = await fetch('/api/external-products');
    const result = await response.json();
    $('external-count').textContent = `${result.products.length} items`;
    if (result.available) {
      $('connection').textContent = 'Partner connected';
      $('connection').className = 'status online';
      message.textContent = `Live data received from ${result.source} through REST API.`;
      message.className = 'partner-message success';
      container.innerHTML = result.products.length
        ? result.products.map(p => productCard(p, false)).join('')
        : '<p class="empty">The partner catalog is currently empty.</p>';
    } else {
      $('connection').textContent = 'Partner unavailable';
      $('connection').className = 'status offline';
      message.textContent = `${result.error}. Your local catalog and CRUD operations remain available.`;
      message.className = 'partner-message warning';
      container.innerHTML = '<p class="empty">External products are temporarily unavailable.</p>';
    }
  } catch {
    $('connection').textContent = 'Partner unavailable';
    $('connection').className = 'status offline';
    $('external-count').textContent = '0 items';
    message.textContent = 'Could not contact the integration endpoint. Local functionality is unaffected.';
    message.className = 'partner-message warning';
    container.innerHTML = '';
  }
}

function resetForm() {
  $('product-form').reset();
  $('product-id').value = '';
  $('save-button').textContent = 'Add product';
  $('cancel-edit').classList.add('hidden');
}

$('product-form').addEventListener('submit', async event => {
  event.preventDefault();
  const id = $('product-id').value;
  const payload = {
    name: $('name').value.trim(),
    description: $('description').value.trim(),
    price: Number($('price').value)
  };
  try {
    const response = await fetch(id ? `/api/products/${id}` : '/api/products', {
      method: id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Save failed');
    resetForm();
    await loadLocal();
  } catch (error) {
    alert(error.message);
  }
});

$('local-products').addEventListener('click', async event => {
  const editId = event.target.dataset.edit;
  const deleteId = event.target.dataset.delete;
  if (editId) {
    const response = await fetch(`/api/products/${editId}`);
    if (!response.ok) return alert('Could not load product');
    const p = await response.json();
    $('product-id').value = p.id;
    $('name').value = p.name;
    $('description').value = p.description || '';
    $('price').value = p.price;
    $('save-button').textContent = 'Save changes';
    $('cancel-edit').classList.remove('hidden');
    $('name').focus();
  }
  if (deleteId && confirm('Delete this product?')) {
    const response = await fetch(`/api/products/${deleteId}`, { method: 'DELETE' });
    if (!response.ok) return alert('Could not delete product');
    await loadLocal();
  }
});

$('cancel-edit').addEventListener('click', resetForm);
$('refresh').addEventListener('click', loadExternal);

(async function init() {
  await loadConfig();
  await Promise.all([loadLocal(), loadExternal()]);
})();
