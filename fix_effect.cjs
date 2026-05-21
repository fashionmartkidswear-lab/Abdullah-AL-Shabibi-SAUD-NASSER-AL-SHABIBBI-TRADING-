const fs = require('fs');

const fixEffect = (file, dbTarget, collectionName) => {
  let content = fs.readFileSync(file, 'utf-8');
  if (content.includes(`collection(db, '${dbTarget}')`) && !content.includes(`collection(db, '${collectionName}')`)) {
    content = content.replace(
      `const q = query(collection(db, '${dbTarget}'), orderBy('createdAt', 'desc'));`,
      `const entQ = query(collection(db, '${collectionName}'));\n    onSnapshot(entQ, (snapshot) => {\n      setEntities(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));\n    });\n\n    const q = query(collection(db, '${dbTarget}'), orderBy('createdAt', 'desc'));`
    );
     content = content.replace(
      `const q = query(collection(db, '${dbTarget}'), orderBy('date', 'desc'));`,
      `const entQ = query(collection(db, '${collectionName}'));\n    onSnapshot(entQ, (snapshot) => {\n      setEntities(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));\n    });\n\n    const q = query(collection(db, '${dbTarget}'), orderBy('date', 'desc'));`
    );
    fs.writeFileSync(file, content);
  }
};

fixEffect('src/pages/PurchaseHistory.tsx', 'purchases', 'suppliers');
fixEffect('src/pages/PurchaseReturns.tsx', 'purchaseReturns', 'suppliers');
fixEffect('src/pages/Returns.tsx', 'returns', 'customers');
