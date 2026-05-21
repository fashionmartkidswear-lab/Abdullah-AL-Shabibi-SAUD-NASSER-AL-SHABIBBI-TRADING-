const fs = require('fs');

const fixState = (file, search, replace) => {
  let content = fs.readFileSync(file, 'utf-8');
  if (content.includes(search) && !content.includes('const [entities, setEntities]')) {
    content = content.replace(search, replace);
    fs.writeFileSync(file, content);
  }
};

fixState('src/pages/DeliveryNotes.tsx', 'const [invoices, setInvoices] = useState<Invoice[]>([]);', 'const [invoices, setInvoices] = useState<Invoice[]>([]);\n  const [entities, setEntities] = useState<any[]>([]);');
fixState('src/pages/InvoiceHistory.tsx', 'const [invoices, setInvoices] = useState<Invoice[]>([]);', 'const [invoices, setInvoices] = useState<Invoice[]>([]);\n  const [entities, setEntities] = useState<any[]>([]);');
fixState('src/pages/PurchaseHistory.tsx', 'const [purchases, setPurchases] = useState<Purchase[]>([]);', 'const [purchases, setPurchases] = useState<Purchase[]>([]);\n  const [entities, setEntities] = useState<any[]>([]);');
fixState('src/pages/PurchaseReturns.tsx', 'const [allReturns, setAllReturns] = useState<any[]>([]);', 'const [allReturns, setAllReturns] = useState<any[]>([]);\n  const [entities, setEntities] = useState<any[]>([]);');
fixState('src/pages/Returns.tsx', 'const [allReturns, setAllReturns] = useState<any[]>([]);', 'const [allReturns, setAllReturns] = useState<any[]>([]);\n  const [entities, setEntities] = useState<any[]>([]);');
