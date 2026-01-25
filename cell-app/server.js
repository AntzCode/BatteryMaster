require('dotenv').config();
const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 3000;
const PASSWORD = process.env.PASSWORD;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static('public'));

// Auth middleware
app.use((req, res, next) => {
  const cookies = req.headers.cookie || '';
  if (req.path === '/login' || req.path === '/login.html' || req.path.startsWith('/css') || req.path.startsWith('/js') || cookies.includes(`auth=${PASSWORD}`)) {
    next();
  } else {
    res.redirect('/login');
  }
});

// Login routes
app.get('/login', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

app.post('/login', (req, res) => {
  if (req.body.password === PASSWORD) {
    res.setHeader('Set-Cookie', `auth=${PASSWORD}; HttpOnly; Max-Age=86400`);
    res.redirect('/');
  } else {
    res.send('Invalid password');
  }
});

app.get('/logout', (req, res) => {
  res.setHeader('Set-Cookie', 'auth=; HttpOnly; Max-Age=0');
  res.redirect('/login');
});

// API to get all cells
app.get('/api/cells', (req, res) => {
  const dataDir = path.join(__dirname, 'data');
  const bankParam = req.query.bank;
  let cells = [];
  try {
    const items = fs.readdirSync(dataDir);
    if (bankParam) {
      const bankDir = path.join(dataDir, bankParam);
      if (!fs.existsSync(bankDir) || !fs.statSync(bankDir).isDirectory()) {
        return res.status(404).json({error: 'Bank not found'});
      }
      const files = fs.readdirSync(bankDir).filter(f => f.endsWith('.json'));
      cells = files.map(f => {
        try {
          const data = JSON.parse(fs.readFileSync(path.join(bankDir, f), 'utf8'));
          return { cellNumber: f.replace('.json', ''), bank: bankParam, ...data };
        } catch (e) {
          console.error(e);
          return null;
        }
      }).filter(Boolean);
    } else {
      // all banks + legacy
      items.forEach(item => {
        const itemPath = path.join(dataDir, item);
        if (fs.existsSync(itemPath)) {
          const stat = fs.statSync(itemPath);
          if (stat.isDirectory() && !item.startsWith('.')) {
            // bank
            try {
              const files = fs.readdirSync(itemPath).filter(f => f.endsWith('.json'));
              files.forEach(f => {
                try {
                  const data = JSON.parse(fs.readFileSync(path.join(itemPath, f), 'utf8'));
                  cells.push({ cellNumber: f.replace('.json', ''), bank: item, ...data });
                } catch (e) {
                  console.error(e);
                }
              });
            } catch (e) {
              console.error(e);
            }
          } else if (item.endsWith('.json')) {
            // legacy flat file
            try {
              const data = JSON.parse(fs.readFileSync(itemPath, 'utf8'));
              cells.push({ cellNumber: item.replace('.json', ''), bank: 'legacy', ...data });
            } catch (e) {
              console.error(e);
            }
          }
        }
      });
    }
    cells.sort((a, b) => {
      const bankA = a.bank || 'legacy';
      const bankB = b.bank || 'legacy';
      if (bankA !== bankB) return bankA.localeCompare(bankB);
      return parseInt(a.cellNumber) - parseInt(b.cellNumber);
    });
    res.json(cells);
  } catch (err) {
    res.status(500).json({error: err.message});
  }
});

// API to save cell
app.post('/api/cells', (req, res) => {
  const cell = req.body;
  if (!cell.cellNumber) return res.status(400).send('Cell number required');
  cell.bank = cell.bank || 'legacy';
  const bankDir = path.join(__dirname, 'data', cell.bank);
  fs.mkdirSync(bankDir, { recursive: true });
  const filePath = path.join(bankDir, `${cell.cellNumber}.json`);
  let existing = {};
  if (fs.existsSync(filePath)) {
    existing = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  }
  const updated = { ...existing, ...cell };
  if (updated.voltageRecharge && !updated.rechargeDate) {
    updated.rechargeDate = new Date().toISOString().split('T')[0];
  }
  if (updated.voltage7days && !updated.voltage7daysDate) {
    updated.voltage7daysDate = new Date().toISOString().split('T')[0];
  }
  fs.writeFileSync(filePath, JSON.stringify(updated, null, 2));
  res.sendStatus(200);
});

// API to get single cell
app.get('/api/cells/:bank/:cellNumber', (req, res) => {
  const filePath = path.join(__dirname, 'data', req.params.bank, `${req.params.cellNumber}.json`);
  if (fs.existsSync(filePath)) {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    res.json({ bank: req.params.bank, ...data });
  } else {
    res.status(404).send('Cell not found');
  }
});

app.get('/api/banks', (req, res) => {
  const dataDir = path.join(__dirname, 'data');
  fs.readdir(dataDir, (err, items) => {
    if (err) return res.status(500).json({error: err.message});
    const banks = items
      .filter(item => {
        try {
          const itemPath = path.join(dataDir, item);
          return fs.statSync(itemPath).isDirectory() && !item.startsWith('.');
        } catch {
          return false;
        }
      })
      .sort();
    res.json(banks);
  });
});

app.listen(PORT, () => console.log(`Server running on port ${PORT}`));