// Paste into the browser console on the live site while logged in as the OWNER (#2015).
// Defines setFlag(name, true|false). It writes one value, the same one the Feature Flags screen writes.
window.setFlag = async (name, on) => {
  const ALLOWED = ['private_secrets', 'private_parent_email', 'private_devices', 'private_passkeys', 'convo_index'];
  if (!ALLOWED.includes(name)) { console.log('❌ Unknown flag. Use one of:', ALLOWED.join(', ')); return; }
  if (typeof me === 'undefined' || !me || me.number !== ADMIN_NUMBER) { console.log('❌ Owner only. Log in as the owner (#2015) first.'); return; }
  if (typeof on !== 'boolean') { console.log('❌ Second argument must be true or false.'); return; }
  await fbdb.ref('admin_site/feature_flags/' + name).set(on);
  _featureFlagsCache[name] = on;
  const back = (await fbdb.ref('admin_site/feature_flags/' + name).once('value')).val();
  console.log((back === on ? '✅ ' : '❌ ') + name + ' is now ' + (back ? 'ON' : 'off') + '. Reload the app on your devices to pick it up.');
};
console.log('Ready. Example:  await setFlag("private_secrets", true)');
