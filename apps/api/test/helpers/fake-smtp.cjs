/**
 * A small mail server for tests: it takes any mailbox with the password "right-password", refuses addresses that start
 * with "refused", and keeps what it gets. Nothing leaves the computer.
 * As a program: node test/helpers/fake-smtp.cjs 2526
 */
const net = require('net');

function startFakeSmtp(port = 0) {
  const messages = [];
  const server = net.createServer((socket) => {
    let mail = { user: null, to: [] };
    let data = null;
    let left = '';
    const say = (line) => socket.write(`${line}\r\n`);
    const login = (encoded) => {
      const [, user, password] = Buffer.from(encoded, 'base64').toString('utf8').split('\0');
      mail.user = user;
      say(password === 'right-password' ? '235 ok' : '535 5.7.8 authentication failed');
    };
    let waitingForLogin = false;
    const line = (l) => {
      if (data !== null) {
        if (l !== '.') return void data.push(l.startsWith('..') ? l.slice(1) : l);
        messages.push({ user: mail.user, from: mail.from, to: mail.to, raw: data.join('\r\n') });
        data = null;
        mail = { user: mail.user, to: [] };
        return say('250 queued');
      }
      if (waitingForLogin) {
        waitingForLogin = false;
        return login(l);
      }
      const command = l.toUpperCase();
      if (command.startsWith('EHLO')) return socket.write('250-fake\r\n250 AUTH PLAIN\r\n');
      if (command.startsWith('AUTH PLAIN')) {
        if (l.length > 11) return login(l.slice(11));
        waitingForLogin = true;
        return say('334 ');
      }
      if (command.startsWith('MAIL FROM')) mail.from = /<(.*?)>/.exec(l)[1];
      if (command.startsWith('RCPT TO')) {
        const to = /<(.*?)>/.exec(l)[1];
        if (to.startsWith('refused')) return say('550 5.1.1 no such mailbox');
        mail.to.push(to);
      }
      if (command === 'DATA') {
        data = [];
        return say('354 go on');
      }
      if (command === 'QUIT') {
        say('221 bye');
        return socket.end();
      }
      say('250 ok');
    };
    socket.on('error', () => undefined);
    socket.on('data', (chunk) => {
      const parts = (left + chunk.toString('latin1')).split('\r\n');
      left = parts.pop();
      parts.forEach(line);
    });
    say('220 fake ESMTP');
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve({ port: server.address().port, messages, close: () => server.close() })));
}

module.exports = { startFakeSmtp };
if (require.main === module) void startFakeSmtp(Number(process.argv[2]) || 2526).then((s) => console.log(`Fake mail server on 127.0.0.1:${s.port}`));
