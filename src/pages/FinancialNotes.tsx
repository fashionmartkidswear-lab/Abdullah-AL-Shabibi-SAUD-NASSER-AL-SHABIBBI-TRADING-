import React, { useState, useEffect } from 'react';
import { collection, onSnapshot, query, orderBy, writeBatch, doc, getDoc, limit } from '../lib/firebase';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { Plus, Trash2, Save, X, Search, FileText, User, Receipt, Calculator, Printer, FileDown, Table, History, ArrowLeft, ArrowRight, ArrowLeftToLine, ArrowRightToLine, Check, Edit2, FolderOpen, Settings, Truck, CreditCard, FileSpreadsheet } from 'lucide-react';
import { formatCurrency, cn, handleFirestoreError, OperationType } from '../lib/utils';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

interface Entity { id: string; name: string; currentBalance: number; }

export function FinancialNotes({ type, setView }: { type: 'credit' | 'debit', setView: (v: string) => void }) {
  const { user } = useAuth();
  const [entities, setEntities] = useState<Entity[]>([]);
  const [selectedEntity, setSelectedEntity] = useState<Entity | null>(null);
  const [amount, setAmount] = useState<number>(0);
  const [reason, setReason] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showResults, setShowResults] = useState(false);
  const [allNotes, setAllNotes] = useState<any[]>([]);

  const collectionName = type === 'credit' ? 'credit_notes' : 'debit_notes';
  const entityCollection = type === 'credit' ? 'customers' : 'suppliers';
  const prefix = type === 'credit' ? 'CRN' : 'DBN';

  useEffect(() => {
    const qE = query(collection(db, entityCollection), orderBy('name'));
    const unsubscribeE = onSnapshot(qE, (s) => setEntities(s.docs.map(d => ({ id: d.id, ...d.data() } as Entity))));

    const qN = query(collection(db, collectionName), orderBy('createdAt', 'desc'), limit(100));
    const unsubscribeN = onSnapshot(qN, (s) => setAllNotes(s.docs.map(d => ({ id: d.id, ...d.data() }))));

    return () => { unsubscribeE(); unsubscribeN(); };
  }, [type]);

  const saveNote = async () => {
    if (!selectedEntity || amount <= 0 || !reason) return alert('Please complete all fields.');

    try {
      const batch = writeBatch(db);
      const timestamp = new Date().toISOString();
      const noteRef = doc(collection(db, collectionName));
      const noteNumber = `${prefix}-${Date.now().toString().slice(-6)}`;

      batch.set(noteRef, {
        noteNumber,
        date: timestamp,
        entityId: selectedEntity.id,
        entityName: selectedEntity.name,
        amount,
        reason,
        status: 'issued',
        createdBy: user?.uid,
        createdAt: timestamp
      });

      const eRef = doc(db, entityCollection, selectedEntity.id);
      const eDoc = await getDoc(eRef);
      if (eDoc.exists()) {
        const currentBal = eDoc.data().currentBalance || 0;
        batch.update(eRef, { currentBalance: currentBal - amount });
      }

      const txRef = doc(collection(db, 'transactions'));
      batch.set(txRef, {
        date: timestamp,
        type: type === 'credit' ? 'credit' : 'debit',
        amount,
        reference: noteNumber,
        description: `${type === 'credit' ? 'Credit' : 'Debit'} Note Issued to ${selectedEntity.name}`,
        createdAt: timestamp
      });

      await batch.commit();
      alert(`${type.toUpperCase()} NOTE ${noteNumber} ISSUED.`);
      reset();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${collectionName}/save`);
    }
  };

  const reset = () => {
    setSelectedEntity(null);
    setAmount(0);
    setReason('');
    setSearchQuery('');
  };

  const filteredEntities = entities.filter(e => e.name.toLowerCase().includes(searchQuery.toLowerCase()));

  const exportToPDF = () => {
    const doc = new jsPDF();
    doc.setFontSize(20);
    doc.text(`${type.toUpperCase()} NOTES LEDGER`, 15, 20);
    doc.setFontSize(10);
    doc.text(`Generated on: ${new Date().toLocaleString()}`, 15, 28);

    autoTable(doc, {
      startY: 35,
      head: [['Note #', 'Date', 'Recipient', 'Amount', 'Reason']],
      body: allNotes.map(n => [
        n.noteNumber,
        new Date(n.date).toLocaleDateString(),
        n.entityName,
        formatCurrency(n.amount),
        n.reason
      ]),
      theme: 'grid',
      headStyles: { fillColor: type === 'credit' ? [30, 41, 59] : [153, 27, 27] }
    });

    doc.save(`${type}_notes_ledger.pdf`);
  };

  const exportToExcel = () => {
    const wsData = [
      [`${type.toUpperCase()} NOTES LEDGER`],
      [`Generated on: ${new Date().toLocaleString()}`],
      [],
      ['Note Number', 'Date', 'Recipient', 'Amount', 'Reason', 'Status']
    ];

    allNotes.forEach(n => {
      wsData.push([
        n.noteNumber,
        new Date(n.date).toLocaleDateString(),
        n.entityName,
        n.amount,
        n.reason,
        n.status
      ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(wsData);

    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 5 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 5 } }
    ];

    ws['!cols'] = [
      { wch: 15 }, { wch: 15 }, { wch: 40 }, { wch: 15 }, { wch: 40 }, { wch: 15 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Notes Ledger");
    XLSX.writeFile(wb, `${type}_notes_ledger.xlsx`);
  };

  const deleteNote = async (note: any) => {
    if (!window.confirm(`Are you sure you want to VOID note ${note.noteNumber}? This will revert the balance adjustment.`)) return;

    try {
      const batch = writeBatch(db);
      const timestamp = new Date().toISOString();

      batch.delete(doc(db, collectionName, note.id));

      const eRef = doc(db, entityCollection, note.entityId);
      const eDoc = await getDoc(eRef);
      if (eDoc.exists()) {
        const currentBal = eDoc.data().currentBalance || 0;
        batch.update(eRef, { currentBalance: currentBal + note.amount });
      }

      const txRef = doc(collection(db, 'transactions'));
      batch.set(txRef, {
        date: timestamp,
        type: type === 'credit' ? 'debit' : 'credit',
        amount: note.amount,
        reference: `VOID-${note.noteNumber}`,
        description: `Voided ${type} Note for ${note.entityName}`,
        createdAt: timestamp
      });

      await batch.commit();
      alert(`Note ${note.noteNumber} voided and balance reverted.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `${collectionName}/delete`);
    }
  };

  const printSingleNote = (n: any) => {
    const doc = new jsPDF();
    doc.setFontSize(22);
    doc.text(`${type.toUpperCase()} VOUCHER / NOTE`, 105, 20, { align: 'center' });
    
    doc.setFontSize(10);
    doc.text(`Voucher #: ${n.noteNumber}`, 15, 40);
    doc.text(`Date: ${new Date(n.date).toLocaleDateString()}`, 15, 45);
    
    doc.line(15, 50, 195, 50);
    
    doc.setFontSize(12);
    doc.text(`Recipient: ${n.entityName}`, 15, 60);
    doc.text(`Amount: ${formatCurrency(n.amount)}`, 15, 70);
    
    doc.setFontSize(10);
    doc.text(`Description / Reason:`, 15, 85);
    doc.text(n.reason, 15, 92, { maxWidth: 180 });
    
    doc.line(15, 120, 195, 120);
    doc.text('Authorized Signature', 150, 140);
    
    doc.save(`Note_${n.noteNumber}.pdf`);
  };

  return (
    <div className="h-full flex flex-col bg-[#F0F0F0]">
      {/* Top Toolbar (Classic ERP Layout) */}
      <div className="bg-[#E5E7EB] border-b border-gray-400 py-1 px-2 flex flex-wrap items-stretch justify-between shadow-sm select-none shrink-0">
        <div className="flex">
          {/* File Actions */}
          <div className="flex items-center px-2 border-r border-gray-400">
            <button onClick={reset} className="flex flex-col items-center justify-center min-w-[50px] p-1.5 hover:bg-gray-300 rounded focus:outline-none">
              <Plus className="text-blue-600 mb-0.5" size={20} />
              <span className="text-[10px] text-gray-800">New</span>
            </button>
            <button className="flex flex-col items-center justify-center min-w-[50px] p-1.5 opacity-50 cursor-not-allowed">
              <Edit2 className="text-gray-600 mb-0.5" size={20} />
              <span className="text-[10px] text-gray-800">Edit</span>
            </button>
            <button className="flex flex-col items-center justify-center min-w-[50px] p-1.5 hover:bg-gray-300 rounded focus:outline-none">
              <Search className="text-blue-500 mb-0.5" size={20} />
              <span className="text-[10px] text-gray-800">Find</span>
            </button>
          </div>

          {/* Document Actions */}
          <div className="flex items-center px-2 border-r border-gray-400">
            <button onClick={saveNote} className="flex flex-col items-center justify-center min-w-[50px] p-1.5 hover:bg-gray-300 rounded focus:outline-none">
              <Save className="text-blue-800 mb-0.5" size={20} />
              <span className="text-[10px] text-gray-800">Save</span>
            </button>
            <button className="flex flex-col items-center justify-center min-w-[50px] p-1.5 opacity-50 cursor-not-allowed">
              <Check className="text-green-600 mb-0.5" size={20} />
              <span className="text-[10px] text-gray-800">Post</span>
            </button>
            <button className="flex flex-col items-center justify-center min-w-[50px] p-1.5 opacity-50 cursor-not-allowed">
              <X className="text-red-500 mb-0.5" size={20} />
              <span className="text-[10px] text-gray-800">Delete</span>
            </button>
          </div>

          {/* Export/Print */}
          <div className="flex items-center px-2 border-r border-gray-400">
            <button onClick={exportToPDF} className="flex flex-col items-center justify-center min-w-[50px] p-1.5 hover:bg-gray-300 rounded focus:outline-none">
              <FileText className="text-red-600 mb-0.5" size={20} />
              <span className="text-[10px] text-gray-800">Exp. PDF</span>
            </button>
            <button onClick={exportToExcel} className="flex flex-col items-center justify-center min-w-[50px] p-1.5 hover:bg-gray-300 rounded focus:outline-none">
              <FileSpreadsheet className="text-green-600 mb-0.5" size={20} />
              <span className="text-[10px] text-gray-800">Exp. Excel</span>
            </button>
            <button onClick={exportToPDF} className="flex flex-col items-center justify-center min-w-[50px] p-1.5 hover:bg-gray-300 rounded focus:outline-none">
              <Search className="text-indigo-600 mb-0.5" size={20} />
              <span className="text-[10px] text-gray-800">Preview</span>
            </button>
            <button onClick={() => window.print()} className="flex flex-col items-center justify-center min-w-[50px] p-1.5 hover:bg-gray-300 rounded focus:outline-none">
              <Printer className="text-gray-700 mb-0.5" size={20} />
              <span className="text-[10px] text-gray-800">Print</span>
            </button>
          </div>

          {/* Navigation */}
          <div className="flex items-center px-2 border-r border-gray-400">
            <button className="flex flex-col items-center justify-center min-w-[40px] p-1.5 hover:bg-gray-300 rounded focus:outline-none opacity-50">
              <ArrowLeftToLine className="text-blue-500 mb-0.5" size={16} />
              <span className="text-[9px] text-gray-800 mt-1">First</span>
            </button>
            <button className="flex flex-col items-center justify-center min-w-[40px] p-1.5 hover:bg-gray-300 rounded focus:outline-none opacity-50">
              <ArrowLeft className="text-blue-500 mb-0.5" size={16} />
              <span className="text-[9px] text-gray-800 mt-1">Prev</span>
            </button>
            <button className="flex flex-col items-center justify-center min-w-[40px] p-1.5 hover:bg-gray-300 rounded focus:outline-none opacity-50">
              <ArrowRight className="text-blue-500 mb-0.5" size={16} />
              <span className="text-[9px] text-gray-800 mt-1">Next</span>
            </button>
            <button className="flex flex-col items-center justify-center min-w-[40px] p-1.5 hover:bg-gray-300 rounded focus:outline-none opacity-50">
              <ArrowRightToLine className="text-blue-500 mb-0.5" size={16} />
              <span className="text-[9px] text-gray-800 mt-1">Last</span>
            </button>
          </div>
        </div>

        <div className="flex items-center px-2">
          <span className="text-gray-800 text-sm font-semibold mr-4 capitalize">{type === 'debit' ? 'Payment Voucher' : 'Receipt Voucher'}</span>
          <button className="flex flex-col items-center justify-center min-w-[50px] p-1.5 hover:bg-gray-300 rounded focus:outline-none">
            <FolderOpen className="text-yellow-600 mb-0.5" size={20} />
            <span className="text-[10px] text-gray-800">Docs</span>
          </button>
          <button className="flex flex-col items-center justify-center min-w-[50px] p-1.5 hover:bg-gray-300 rounded focus:outline-none">
            <Settings className="text-gray-600 mb-0.5" size={20} />
            <span className="text-[10px] text-gray-800">Options</span>
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 flex flex-col lg:flex-row gap-4">
        {/* Entry Form */}
        <div className="lg:col-span-1 min-w-[320px] bg-white border border-gray-300 shadow-sm overflow-hidden flex flex-col items-start h-fit">
          <div className="w-full bg-[#E5E7EB] border-b border-gray-300 px-3 py-1.5 font-bold text-xs">
            Voucher Details
          </div>
          
          <div className="p-4 w-full space-y-4">
            <div className="space-y-2 relative">
                <label className="text-[10px] font-bold uppercase text-gray-500">Recipient ({type === 'credit' ? 'Customer' : 'Supplier'})</label>
                <div className="flex items-center border border-gray-300 focus-within:border-blue-500 bg-white">
                    <div className="bg-gray-100 p-2 border-r border-gray-300">
                      {type === 'credit' ? <User size={14}/> : <Truck size={14}/>}
                    </div>
                    <input 
                      type="text" 
                      placeholder="Search name..."
                      value={searchQuery}
                      onChange={e => { setSearchQuery(e.target.value); setShowResults(true); }}
                      onFocus={() => setShowResults(true)}
                      className="w-full p-2 text-xs focus:outline-none"
                      style={{ backgroundColor: '#fffefe', borderColor: '#2261b0', borderWidth: '1px', borderStyle: 'solid' }}
                    />
                </div>
                {showResults && searchQuery && (
                  <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-300 shadow-lg z-50 max-h-40 overflow-y-auto">
                    {filteredEntities.map(e => (
                      <button key={e.id} onClick={() => { setSelectedEntity(e); setSearchQuery(e.name); setShowResults(false); }} className="w-full text-left p-2 hover:bg-blue-50 border-b border-gray-100 text-xs flex justify-between">
                        <span>{e.name}</span>
                        <span className="text-gray-400 group-hover:text-blue-500">{formatCurrency(e.currentBalance)}</span>
                      </button>
                    ))}
                  </div>
                )}
            </div>

            <div className="space-y-2">
                <label className="text-[10px] font-bold uppercase text-gray-500">Amount</label>
                <div className="flex items-center border border-gray-300 focus-within:border-blue-500 bg-white group">
                    <div className="bg-gray-100 p-2 border-r border-gray-300 text-gray-600 font-bold">$</div>
                    <input type="number" value={amount} onChange={e => setAmount(Number(e.target.value))} className="w-full p-2 text-sm focus:outline-none font-bold" style={{ backgroundColor: '#e9eeb0' }} />
                </div>
            </div>

            <div className="space-y-2">
                <label className="text-[10px] font-bold uppercase text-gray-500">Narration / Memo</label>
                <textarea 
                  value={reason} 
                  onChange={e => setReason(e.target.value)} 
                  placeholder="Payment remarks..." 
                  className="w-full border border-gray-300 p-2 text-xs focus:outline-none focus:border-blue-500 min-h-[80px]"
                ></textarea>
            </div>
            
            <button onClick={saveNote} className="w-full py-2 bg-blue-600 text-white font-bold text-xs uppercase tracking-wider hover:bg-blue-700 transition-colors shadow">
              Confirm {type.toUpperCase()} Note
            </button>
          </div>
        </div>

        {/* Ledger View History */}
        <div className="flex-1 bg-white border border-gray-300 shadow-sm flex flex-col h-full overflow-hidden">
          <div className="bg-[#E5E7EB] border-b border-gray-300 px-3 py-1.5 flex justify-between items-center" style={{ backgroundColor: '#3c4b39', color: 'white' }}>
             <span className="font-bold text-xs">Recent Vouchers</span>
          </div>
          <div className="flex-1 overflow-x-auto overflow-y-auto">
             <table className="w-full text-left border-collapse min-w-max">
               <thead>
                 <tr className="text-[10px] bg-gray-50 text-gray-600 border-b border-gray-300 uppercase">
                   <th className="p-2 border-r border-gray-200">Date</th>
                   <th className="p-2 border-r border-gray-200 w-32">Note #</th>
                   <th className="p-2 border-r border-gray-200">Recipient Name</th>
                   <th className="p-2 border-r border-gray-200">Remarks</th>
                   <th className="p-2 border-r border-gray-200 text-right w-32">Amount</th>
                   <th className="p-2 text-center w-16">Acts</th>
                 </tr>
               </thead>
               <tbody className="text-xs">
                 {allNotes.map(n => (
                   <tr key={n.id} className="border-b border-gray-200 hover:bg-yellow-50 align-top group">
                     <td className="p-2 border-r border-gray-200 text-gray-500">{new Date(n.date).toLocaleDateString()}</td>
                     <td className="p-2 border-r border-gray-200 text-blue-700 font-medium">{n.noteNumber}</td>
                     <td className="p-2 border-r border-gray-200 font-bold">{n.entityName}</td>
                     <td className="p-2 border-r border-gray-200 text-gray-600 break-words">{n.reason}</td>
                     <td className="p-2 border-r border-gray-200 text-right text-red-600 font-mono font-bold bg-gray-50/50">{formatCurrency(n.amount)}</td>
                     <td className="p-2 text-center">
                       <div className="flex justify-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                         <button onClick={() => printSingleNote(n)} className="p-1 text-gray-600 hover:text-blue-600" title="Print/PDF"><Printer size={14}/></button>
                         <button onClick={() => deleteNote(n)} className="p-1 text-red-400 hover:text-red-600" title="Void"><Trash2 size={14}/></button>
                       </div>
                     </td>
                   </tr>
                 ))}
                 {allNotes.length === 0 && (
                   <tr>
                     <td colSpan={6} className="py-8 text-center text-xs text-gray-400">No data found in ledger.</td>
                   </tr>
                 )}
               </tbody>
             </table>
          </div>
          <div className="bg-[#E5E7EB] border-t border-gray-300 p-2 flex justify-end gap-6 text-[11px] font-bold">
             <div className="flex items-center gap-2">
                <span className="text-gray-500">Total Count:</span>
                <span className="text-black">{allNotes.length}</span>
             </div>
             <div className="flex items-center gap-2">
                <span className="text-gray-500">Gross Total:</span>
                <span className="text-black">{formatCurrency(allNotes.reduce((s, n) => s + n.amount, 0))}</span>
             </div>
          </div>
        </div>
      </div>
    </div>
  );
}
