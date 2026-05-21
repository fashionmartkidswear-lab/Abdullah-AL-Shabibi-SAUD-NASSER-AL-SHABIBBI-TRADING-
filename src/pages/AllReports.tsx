import React, { useState, useEffect } from 'react';
import { collection, query, where, getDocs, onSnapshot, orderBy } from '../lib/firebase';
import { db } from '../lib/firebase';
import { 
  FileText, 
  Search, 
  Calendar, 
  Package, 
  Truck, 
  FileSpreadsheet, 
  Printer, 
  ArrowRight,
  Filter,
  BarChart3,
  TrendingUp,
  Box,
  Layers,
  Bookmark,
  Plus,
  X
} from 'lucide-react';
import { formatCurrency, cn, handleFirestoreError, OperationType } from '../lib/utils';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import ExcelJS from 'exceljs';

interface ReportData {
  id: string;
  name: string;
  barcode: string;
  uom: string;
  quantity: number;
  rate: number;
  vatAmount: number;
  amount: number;
  transactions: number;
  date?: string;
  reference?: string;
  supplierVatTin?: string;
  supplierName?: string;
  supplierId?: string;
  brandName?: string;
}

interface Entity {
  id: string;
  name: string;
  brand?: string;
  supplierId?: string;
}

export function AllReports() {
  const [reportTab, setReportTab] = useState<'item' | 'supplier' | 'brand' | 'customer'>('item');
  const [transactionType, setTransactionType] = useState<'sales' | 'purchases' | 'sales-return' | 'purchase-return'>('sales');
  const [entities, setEntities] = useState<Entity[]>([]);
  const [selectedId, setSelectedId] = useState('ALL');
  const [items, setItems] = useState<Entity[]>([]);
  const [startDate, setStartDate] = useState(new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0]);
  const [endDate, setEndDate] = useState(new Date().toISOString().split('T')[0]);
  const [reportResults, setReportResults] = useState<ReportData[]>([]);
  const [loading, setLoading] = useState(false);

  // Fetch entities based on report type
  useEffect(() => {
    const colName = reportTab === 'item' ? 'items' : (reportTab === 'supplier' ? 'suppliers' : (reportTab === 'customer' ? 'customers' : 'brands'));
    const unsub = onSnapshot(collection(db, colName), (snap) => {
      setEntities(snap.docs.map(d => ({ id: d.id, name: d.data().name })));
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, colName);
    });
    return () => unsub();
  }, [reportTab]);

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'items'), (snap) => {
      setItems(snap.docs.map(d => {
        const data = d.data();
        return { 
          id: d.id, 
          name: data.name || data.itemName || data.productName || data.description || 'Unnamed Item', 
          brand: data.brand 
        };
      }));
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'items');
    });
    return () => unsub();
  }, []);

  const groupedResults = React.useMemo(() => {
    if (reportTab === 'item') return [];
    
    if (reportTab === 'supplier' || reportTab === 'customer') {
      const groupsMap = new Map<string, { name: string; vatTin: string; items: ReportData[]; totalQty: number; totalVat: number; totalAmt: number }>();
      
      reportResults.forEach(item => {
        const key = reportTab === 'supplier' ? (item.supplierId || item.supplierName || 'unknown') : (item.id.split('-')[0] || 'unknown');
        let group = groupsMap.get(key);
        if (!group) {
          group = { 
            name: (reportTab === 'supplier' ? item.supplierName : (item.id.split('-')[0] === 'unknown' ? 'Unknown Customer' : item.supplierName)) || '-', 
            vatTin: (reportTab === 'supplier' ? item.supplierVatTin : '-') || '-', 
            items: [],
            totalQty: 0,
            totalVat: 0,
            totalAmt: 0
          };
          groupsMap.set(key, group);
        }
        group.items.push(item);
        group.totalQty += item.quantity;
        group.totalVat += item.vatAmount;
        group.totalAmt += item.amount;
      });
      // Try to improve names for customer report if possible 
      if (reportTab === 'customer') {
         groupsMap.forEach((val, key) => {
            const firstItem = val.items[0];
            // We'll store customerName in supplierName field for reuse if needed or just use results
         });
      }
      return Array.from(groupsMap.values()).map(g => ({
         ...g,
         supplierName: g.name, // compatibility with existing UI
         supplierVatTin: g.vatTin
      }));
    }

    if (reportTab === 'brand') {
      const groupsMap = new Map<string, { brandName: string; items: ReportData[]; totalQty: number; totalVat: number; totalAmt: number }>();
      
      reportResults.forEach(item => {
        const brandName = item.brandName || 'Unbranded';
        let group = groupsMap.get(brandName);
        if (!group) {
          group = { 
            brandName: brandName, 
            items: [],
            totalQty: 0,
            totalVat: 0,
            totalAmt: 0
          };
          groupsMap.set(brandName, group);
        }
        group.items.push(item);
        group.totalQty += item.quantity;
        group.totalVat += item.vatAmount;
        group.totalAmt += item.amount;
      });
      return Array.from(groupsMap.values());
    }

    return [];
  }, [reportResults, reportTab]);

  const generateReport = async () => {
    setLoading(true);
    try {
      const results: ReportData[] = [];
      const resultsMap = new Map<string, ReportData>();
      
      // Fetch fresh items meta
      const metaSnap = await getDocs(collection(db, 'items'));
      const itemsMetaMap = new Map();
      metaSnap.docs.forEach(doc => {
        const d = doc.data();
        const itemObj = { id: doc.id, ...d };
        itemsMetaMap.set(doc.id, itemObj);
        if (d.barcode) itemsMetaMap.set(d.barcode, itemObj);
      });

      // Fetch brands mapping
      const brandsSnap = await getDocs(collection(db, 'brands'));
      const brandsMap = new Map();
      brandsSnap.docs.forEach(b => brandsMap.set(b.id, b.data().name));

      const start = new Date(startDate);
      start.setHours(0, 0, 0, 0);
      const end = new Date(endDate);
      end.setHours(23, 59, 59, 999);

      if (transactionType === 'sales') {
        const invoicesRef = collection(db, 'invoices');
        const invoiceSnap = await getDocs(invoicesRef);

        const customersSnap = await getDocs(collection(db, 'customers'));
        const customersMap = new Map();
        customersSnap.docs.forEach(doc => customersMap.set(doc.id, doc.data()));
        
        let matchedCount = 0;
        invoiceSnap.docs.forEach(doc => {
          const data = doc.data();
          const docDateRaw = data.date || data.createdAt;
          if (!docDateRaw) return;
          const dateStr = docDateRaw.split('T')[0];
          
          if (dateStr >= startDate && dateStr <= endDate) {
            matchedCount++;
            const isCustomerMatch = reportTab === 'customer' ? (selectedId === 'ALL' || data.customerId === selectedId) : true;
            
            if (isCustomerMatch) {
              const customerMeta = customersMap.get(data.customerId) || {};
              (data.items || []).forEach((item: any, idx: number) => {
                const itemId = item.id || item.itemId || item.item_id || item.barcode;
                if (!itemId) return;

                const meta = itemsMetaMap.get(itemId) || {};
                const actualItemId = meta.id || itemId;
                const bIdOfItem = meta.brand || item.brand || '';
                
                const bNameOfItem = meta.brandName || brandsMap.get(bIdOfItem) || (bIdOfItem && bIdOfItem.length > 3 ? bIdOfItem : '');
                const selectedBrandName = brandsMap.get(selectedId);

                // Filter logic
                let isMatch = false;
                if (reportTab === 'item') {
                  isMatch = (selectedId === 'ALL' || actualItemId === selectedId || meta.id === selectedId);
                } else if (reportTab === 'brand') {
                  isMatch = (selectedId === 'ALL' || bIdOfItem === selectedId || (selectedBrandName && bNameOfItem === selectedBrandName));
                } else if (reportTab === 'customer') {
                  isMatch = true; // Already matched by customer ID above
                }

                if (isMatch) {
                  const uniqueKey = reportTab === 'item' ? actualItemId : `${actualItemId}-${doc.id}-${idx}`;
                  const bName = meta.brandName || brandsMap.get(bIdOfItem) || (bIdOfItem && bIdOfItem.length > 3 ? bIdOfItem : 'Unbranded');
                  
                  if (reportTab === 'item') {
                    const existing = resultsMap.get(actualItemId) || { 
                      id: actualItemId, 
                      name: item.name || meta.name || 'Unnamed Item', 
                      barcode: item.barcode || meta.barcode || '-',
                      uom: item.unit || meta.unit || '-',
                      quantity: 0, 
                      rate: 0,
                      vatAmount: 0,
                      amount: 0, 
                      transactions: 0 
                    };
                    
                    const itemTotal = Number(item.total || 0);
                    const itemQty = Number(item.qty || 0);
                    const vatAmt = item.vatAmount !== undefined ? Number(item.vatAmount) : (itemTotal * (5/105));
                    
                    existing.quantity += itemQty;
                    existing.amount += itemTotal;
                    existing.vatAmount += vatAmt;
                    existing.transactions += 1;
                    existing.rate = Number(item.price || 0) || (existing.quantity > 0 ? (existing.amount - existing.vatAmount) / existing.quantity : 0);
                    resultsMap.set(actualItemId, existing);
                  } else {
                    const row: ReportData = {
                      id: reportTab === 'customer' ? `${data.customerId || 'unknown'}-${uniqueKey}` : uniqueKey,
                      date: docDateRaw,
                      reference: data.invoiceNumber || data.id,
                      name: item.name || meta.name || 'Unnamed Item',
                      barcode: item.barcode || meta.barcode || '-',
                      uom: item.unit || meta.unit || '-',
                      quantity: Number(item.qty || 0),
                      rate: Number(item.price || 0),
                      vatAmount: item.vatAmount !== undefined ? Number(item.vatAmount) : (Number(item.total || 0) * (5/105)),
                      amount: Number(item.total || 0),
                      transactions: 1,
                      brandName: bName,
                      supplierName: data.customerName || customerMeta.name || '-'
                    };
                    results.push(row);
                  }
                }
              });
            }
          }
        });
        console.log(`[REPORT] Matched ${matchedCount} invoices in date range`);
      } else if (transactionType === 'sales-return') {
        const returnsRef = collection(db, 'returns');
        const returnsSnap = await getDocs(returnsRef);

        const customersSnap = await getDocs(collection(db, 'customers'));
        const customersMap = new Map();
        customersSnap.docs.forEach(doc => customersMap.set(doc.id, doc.data()));
        
        returnsSnap.docs.forEach(doc => {
          const data = doc.data();
          const docDateRaw = data.date || data.createdAt;
          if (!docDateRaw) return;
          const dateStr = docDateRaw.split('T')[0];
          
          if (dateStr >= startDate && dateStr <= endDate) {
            const isCustomerMatch = reportTab === 'customer' ? (selectedId === 'ALL' || data.customerId === selectedId) : true;
            
            if (isCustomerMatch) {
              const customerMeta = customersMap.get(data.customerId) || {};
              (data.items || []).forEach((item: any, idx: number) => {
                const itemId = item.id || item.itemId || item.item_id || item.barcode;
                if (!itemId) return;

                const meta = itemsMetaMap.get(itemId) || {};
                const actualItemId = meta.id || itemId;
                const bIdOfItem = meta.brand || item.brand || '';
                const bNameOfItem = meta.brandName || brandsMap.get(bIdOfItem) || (bIdOfItem && bIdOfItem.length > 3 ? bIdOfItem : '');
                const selectedBrandName = brandsMap.get(selectedId);

                let isMatch = false;
                if (reportTab === 'item') {
                  isMatch = (selectedId === 'ALL' || actualItemId === selectedId || meta.id === selectedId);
                } else if (reportTab === 'brand') {
                  isMatch = (selectedId === 'ALL' || bIdOfItem === selectedId || (selectedBrandName && bNameOfItem === selectedBrandName));
                } else if (reportTab === 'customer') {
                  isMatch = true;
                }

                if (isMatch) {
                  const bName = meta.brandName || brandsMap.get(bIdOfItem) || (bIdOfItem && bIdOfItem.length > 3 ? bIdOfItem : 'Unbranded');
                  const itemTotal = Number(item.total || 0);
                  const itemQty = Number(item.qty || 0);
                  const vatAmt = item.vatAmount !== undefined ? Number(item.vatAmount) : (itemTotal * (5/105));

                  if (reportTab === 'item') {
                    const existing = resultsMap.get(actualItemId) || { 
                      id: actualItemId, 
                      name: `(SR) ${item.name || meta.name || 'Unnamed Item'}`, 
                      barcode: item.barcode || meta.barcode || '-',
                      uom: item.unit || meta.unit || '-',
                      quantity: 0, 
                      rate: 0,
                      vatAmount: 0,
                      amount: 0, 
                      transactions: 0 
                    };
                    existing.quantity += itemQty;
                    existing.amount += itemTotal;
                    existing.vatAmount += vatAmt;
                    existing.transactions += 1;
                    existing.rate = Number(item.price || 0);
                    resultsMap.set(actualItemId, existing);
                  } else {
                    results.push({
                      id: `SR-${doc.id}-${idx}`,
                      date: docDateRaw,
                      reference: data.returnNumber || data.id,
                      name: `(SR) ${item.name || meta.name || 'Unnamed Item'}`,
                      barcode: item.barcode || meta.barcode || '-',
                      uom: item.unit || meta.unit || '-',
                      quantity: itemQty,
                      rate: Number(item.price || 0),
                      vatAmount: vatAmt,
                      amount: itemTotal,
                      transactions: 1,
                      brandName: bName,
                      supplierName: data.customerName || customerMeta.name || '-'
                    });
                  }
                }
              });
            }
          }
        });
      } else if (transactionType === 'purchases') {
        // Purchases Path
        if (reportTab === 'supplier') {
          const suppliersSnap = await getDocs(collection(db, 'suppliers'));
          const suppliersMap = new Map();
          suppliersSnap.docs.forEach(doc => suppliersMap.set(doc.id, doc.data()));

          const purchasesSnap = await getDocs(collection(db, 'purchases'));
          
          purchasesSnap.docs.forEach(doc => {
            const data = doc.data();
            const docDateRaw = data.date || data.createdAt;
            if (!docDateRaw) return;
            const dateStr = docDateRaw.split('T')[0];
            
            if (dateStr >= startDate && dateStr <= endDate) {
              const isMatch = selectedId === 'ALL' || data.supplierId === selectedId;
              if (isMatch) {
                const supplierMeta = suppliersMap.get(data.supplierId) || {};
                (data.items || []).forEach((item: any, idx: number) => {
                  const itemId = item.id || item.itemId || item.item_id || item.barcode;
                  const meta = itemsMetaMap.get(itemId) || {};
                  results.push({
                    id: `${doc.id}-${idx}`,
                    date: docDateRaw,
                    reference: data.purchaseNumber || data.invoiceNo || data.reference || '-',
                    name: item.name || meta.name || '-',
                    barcode: item.barcode || meta.barcode || '-',
                    uom: item.unit || meta.unit || '-',
                    quantity: Number(item.qty || 0),
                    rate: Number(item.price || 0),
                    vatAmount: Number(item.vatAmount || item.vat || (item.total ? item.total * (5/105) : 0)),
                    amount: Number(item.total || 0),
                    transactions: 1,
                    supplierVatTin: supplierMeta.tinNumber || supplierMeta.vatTin || supplierMeta.taxIdentifier || '-',
                    supplierName: data.supplierName || '-',
                    supplierId: data.supplierId
                  });
                });
              }
            }
          });
        } else {
          // Item or Brand Wise for Purchases
          const purchasesSnap = await getDocs(collection(db, 'purchases'));
          purchasesSnap.docs.forEach(doc => {
            const data = doc.data();
            const docDateRaw = data.date || data.createdAt;
            if (!docDateRaw) return;
            const dateStr = docDateRaw.split('T')[0];
            
            if (dateStr >= startDate && dateStr <= endDate) {
              (data.items || []).forEach((item: any, idx: number) => {
                const itemId = item.id || item.itemId || item.item_id || item.barcode;
                if (!itemId) return;

                const meta = itemsMetaMap.get(itemId) || {};
                const actualItemId = meta.id || itemId;
                const bIdOfItem = meta.brand || item.brand || '';
                const bNameOfItem = meta.brandName || brandsMap.get(bIdOfItem) || (bIdOfItem && bIdOfItem.length > 3 ? bIdOfItem : '');
                const selectedBrandName = brandsMap.get(selectedId);
                
                let isMatch = false;
                if (reportTab === 'item') {
                  isMatch = (selectedId === 'ALL' || actualItemId === selectedId || meta.id === selectedId);
                } else if (reportTab === 'brand') {
                  isMatch = (selectedId === 'ALL' || bIdOfItem === selectedId || (selectedBrandName && bNameOfItem === selectedBrandName));
                }

                if (isMatch) {
                  const bName = meta.brandName || brandsMap.get(bIdOfItem) || (bIdOfItem && bIdOfItem.length > 3 ? bIdOfItem : 'Unbranded');
                  
                  if (reportTab === 'item') {
                    const existing = resultsMap.get(actualItemId) || { 
                      id: actualItemId, 
                      name: item.name || meta.name || 'Unnamed Item', 
                      barcode: item.barcode || meta.barcode || '-',
                      uom: item.unit || meta.unit || '-',
                      quantity: 0, 
                      rate: 0,
                      vatAmount: 0,
                      amount: 0, 
                      transactions: 0 
                    };
                    
                    const itemTotal = Number(item.total || 0);
                    const itemQty = Number(item.qty || 0);
                    const vatAmt = item.vatAmount !== undefined ? Number(item.vatAmount) : (itemTotal * (5/105));
                    
                    existing.quantity += itemQty;
                    existing.amount += itemTotal;
                    existing.vatAmount += vatAmt;
                    existing.transactions += 1;
                    existing.rate = Number(item.price || 0) || (existing.quantity > 0 ? (existing.amount - existing.vatAmount) / existing.quantity : 0);
                    resultsMap.set(actualItemId, existing);
                  } else {
                    results.push({
                      id: `PUR-${actualItemId}-${doc.id}-${idx}`,
                      date: docDateRaw,
                      reference: data.purchaseNumber || `PUR-${doc.id.slice(-6)}`,
                      name: item.name || meta.name || 'Unnamed Item',
                      barcode: item.barcode || meta.barcode || '-',
                      uom: item.unit || meta.unit || '-',
                      quantity: Number(item.qty || 0),
                      rate: Number(item.price || 0),
                      vatAmount: item.vatAmount !== undefined ? Number(item.vatAmount) : (Number(item.total || 0) * (5/105)),
                      amount: Number(item.total || 0),
                      transactions: 1,
                      brandName: bName
                    });
                  }
                }
              });
            }
          });
        }
      } else if (transactionType === 'purchase-return') {
        const returnsRef = collection(db, 'purchase_returns');
        const returnsSnap = await getDocs(returnsRef);

        const suppliersSnap = await getDocs(collection(db, 'suppliers'));
        const suppliersMap = new Map();
        suppliersSnap.docs.forEach(doc => suppliersMap.set(doc.id, doc.data()));
        
        returnsSnap.docs.forEach(doc => {
          const data = doc.data();
          if (!data.date) return;
          const dateStr = data.date.split('T')[0];
          
          if (dateStr >= startDate && dateStr <= endDate) {
            const isSupplierMatch = reportTab === 'supplier' ? (selectedId === 'ALL' || data.supplierId === selectedId) : true;
            
            if (isSupplierMatch) {
              const supplierMeta = suppliersMap.get(data.supplierId) || {};
              (data.items || []).forEach((item: any, idx: number) => {
                const itemId = item.id || item.itemId || item.item_id || item.barcode;
                if (!itemId) return;

                const meta = itemsMetaMap.get(itemId) || {};
                const actualItemId = meta.id || itemId;
                const bIdOfItem = meta.brand || item.brand || '';
                const bNameOfItem = meta.brandName || brandsMap.get(bIdOfItem) || (bIdOfItem && bIdOfItem.length > 3 ? bIdOfItem : '');
                const selectedBrandName = brandsMap.get(selectedId);

                let isMatch = false;
                if (reportTab === 'item') {
                  isMatch = (selectedId === 'ALL' || actualItemId === selectedId || meta.id === selectedId);
                } else if (reportTab === 'brand') {
                  isMatch = (selectedId === 'ALL' || bIdOfItem === selectedId || (selectedBrandName && bNameOfItem === selectedBrandName));
                } else if (reportTab === 'supplier') {
                  isMatch = true;
                }

                if (isMatch) {
                  const bName = meta.brandName || brandsMap.get(bIdOfItem) || (bIdOfItem && bIdOfItem.length > 3 ? bIdOfItem : 'Unbranded');
                  const itemTotal = Number(item.total || 0);
                  const itemQty = Number(item.qty || 0);
                  const vatAmt = item.vatAmount !== undefined ? Number(item.vatAmount) : (itemTotal * (5/105));

                  if (reportTab === 'item') {
                    const existing = resultsMap.get(actualItemId) || { 
                      id: actualItemId, 
                      name: `(PR) ${item.name || meta.name || 'Unnamed Item'}`, 
                      barcode: item.barcode || meta.barcode || '-',
                      uom: item.unit || meta.unit || '-',
                      quantity: 0, 
                      rate: 0,
                      vatAmount: 0,
                      amount: 0, 
                      transactions: 0 
                    };
                    existing.quantity += itemQty;
                    existing.amount += itemTotal;
                    existing.vatAmount += vatAmt;
                    existing.transactions += 1;
                    existing.rate = Number(item.price || 0);
                    resultsMap.set(actualItemId, existing);
                  } else {
                    results.push({
                      id: `PR-${doc.id}-${idx}`,
                      date: data.date,
                      reference: data.returnNumber || data.id,
                      name: `(PR) ${item.name || meta.name || 'Unnamed Item'}`,
                      barcode: item.barcode || meta.barcode || '-',
                      uom: item.unit || meta.unit || '-',
                      quantity: itemQty,
                      rate: Number(item.price || 0),
                      vatAmount: vatAmt,
                      amount: itemTotal,
                      transactions: 1,
                      brandName: bName,
                      supplierName: data.supplierName || supplierMeta.name || '-',
                      supplierId: data.supplierId,
                      supplierVatTin: supplierMeta.tinNumber || supplierMeta.vatTin || '-'
                    });
                  }
                }
              });
            }
          }
        });
      }

      if (reportTab === 'item') {
        setReportResults(Array.from(resultsMap.values()).sort((a, b) => b.amount - a.amount));
      } else if (reportTab === 'brand') {
        setReportResults(results.sort((a, b) => {
          const bCmp = (a.brandName || '').localeCompare(b.brandName || '');
          if (bCmp !== 0) return bCmp;
          return new Date(a.date!).getTime() - new Date(b.date!).getTime();
        }));
      } else {
        setReportResults(results.sort((a, b) => {
          const nameCmp = (a.supplierName || '').localeCompare(b.supplierName || '');
          if (nameCmp !== 0) return nameCmp;
          return new Date(a.date!).getTime() - new Date(b.date!).getTime();
        }));
      }
    } catch (error) {
      console.error("Report Generation Error:", error);
    } finally {
      setLoading(false);
    }
  };

  const exportExcel = async () => {
    const isSupplier = reportTab === 'supplier' || reportTab === 'customer';
    const isBrand = reportTab === 'brand';
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Detailed Report');

    // Set columns
    if (isSupplier || isBrand) {
      worksheet.columns = [
        { key: 'date', width: 15 },
        { key: 'reference', width: 20 },
        { key: 'name', width: 35 },
        { key: 'barcode', width: 20 },
        { key: 'uom', width: 10 },
        { key: 'quantity', width: 12 },
        { key: 'rate', width: 15 },
        { key: 'vatAmount', width: 15 },
        { key: 'amount', width: 18 }
      ];
    } else {
      worksheet.columns = [
        { key: 'sno', width: 10 },
        { key: 'barcode', width: 20 },
        { key: 'name', width: 35 },
        { key: 'uom', width: 10 },
        { key: 'quantity', width: 12 },
        { key: 'rate', width: 15 },
        { key: 'vatAmount', width: 15 },
        { key: 'amount', width: 18 }
      ];
    }

    // Add Title
    worksheet.insertRow(1, [`${reportTab.toUpperCase()} WISE ${transactionType.toUpperCase()} REPORT`]);
    worksheet.mergeCells(1, 1, 1, worksheet.columns.length);
    const titleCell = worksheet.getCell(1, 1);
    titleCell.font = { size: 16, bold: true };
    titleCell.alignment = { horizontal: 'center' };

    // Add info rows
    worksheet.addRow([`Period: ${startDate} to ${endDate}`]);
    const filterName = selectedId === 'ALL' ? 'ALL RECORDS' : entities.find(e => e.id === selectedId)?.name;
    worksheet.addRow([`Filter: ${filterName}`]);
    worksheet.addRow([`Generated: ${new Date().toLocaleString()}`]);
    worksheet.addRow([]); // Blank row

    if (isSupplier || isBrand) {
      groupedResults.forEach((group: any) => {
        // Group Header Row
        const groupTitle = (reportTab === 'supplier' || reportTab === 'customer') 
          ? `${group.supplierName}    ${group.supplierVatTin && group.supplierVatTin !== '-' ? `VAT TIN: ${group.supplierVatTin}` : ''}`
          : `${group.brandName}`;
          
        const groupHeaderRow = worksheet.addRow([groupTitle]);
        worksheet.mergeCells(groupHeaderRow.number, 1, groupHeaderRow.number, worksheet.columns.length);
        groupHeaderRow.font = { bold: true };
        groupHeaderRow.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF1F5F9' }
        };

        // Header Row for the table
        const tableHeader = isSupplier || isBrand 
          ? ['Date', 'Reference', 'Item Name', 'Barcode', 'UOM', 'Qty', 'Rate', 'VAT Amt', 'Total']
          : ['S.No', 'Barcode', 'Item Name', 'UOM', 'Qty', 'Rate', 'VAT Amt', 'Total'];

        // Table Header for group
        const headerRow = worksheet.addRow(tableHeader);
        headerRow.eachCell((cell) => {
          cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FF0F172A' } // Navy
          };
          cell.alignment = { horizontal: 'center' };
        });

        // Items
        group.items.forEach((r: any) => {
          const row = worksheet.addRow([
            r.date ? new Date(r.date).toLocaleDateString() : '-',
            r.reference || '-',
            r.name,
            r.barcode || '-',
            r.uom || '-',
            r.quantity,
            r.rate,
            r.vatAmount,
            r.amount
          ]);
          
          // Format numeric cells
          [6, 7, 8, 9].forEach(colIndex => {
            row.getCell(colIndex).numFmt = colIndex === 6 ? '#,##0.00' : '#,##0.000';
            row.getCell(colIndex).alignment = { horizontal: 'right' };
          });
        });

        // Subtotal row
        const subtotalRow = worksheet.addRow([
          '', '', '', '', `TOTAL FOR ${group.supplierName || group.brandName}`,
          group.totalQty,
          '',
          group.totalVat,
          group.totalAmt
        ]);
        subtotalRow.font = { bold: true };
        subtotalRow.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF8FAFC' } // slate-50
        };
        [6, 8, 9].forEach(colIndex => {
          subtotalRow.getCell(colIndex).numFmt = colIndex === 6 ? '#,##0.00' : '#,##0.000';
          subtotalRow.getCell(colIndex).alignment = { horizontal: 'right' };
        });
        
        worksheet.addRow([]); // Gap between groups
      });
    } else {
      // Table Header
      const headerRow = worksheet.addRow(['S.No', 'Barcode', 'Item Name', 'UOM', 'Qty', 'Rate', 'VAT Amt', 'Total']);
      headerRow.eachCell((cell) => {
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF0F172A' }
        };
        cell.alignment = { horizontal: 'center' };
      });

      reportResults.forEach((r, index) => {
        const row = worksheet.addRow([
          index + 1,
          r.barcode || '-',
          r.name,
          r.uom || '-',
          r.quantity,
          r.rate,
          r.vatAmount,
          r.amount
        ]);
        [5, 6, 7, 8].forEach(colIndex => {
          row.getCell(colIndex).numFmt = colIndex === 5 ? '#,##0.00' : '#,##0.000';
          row.getCell(colIndex).alignment = { horizontal: 'right' };
        });
      });
    }

    // Grand Totals
    worksheet.addRow([]);
    const totalVatValue = reportResults.reduce((sum, r) => sum + r.vatAmount, 0);
    const totalAmtValue = reportResults.reduce((sum, r) => sum + r.amount, 0);

    const vatRow = worksheet.addRow(new Array(worksheet.columns.length - 2).concat(['TOTAL VAT', totalVatValue]));
    const totalRow = worksheet.addRow(new Array(worksheet.columns.length - 2).concat(['GRAND TOTAL', totalAmtValue]));

    vatRow.getCell(worksheet.columns.length - 1).font = { bold: true };
    vatRow.getCell(worksheet.columns.length).numFmt = '#,##0.000';
    vatRow.getCell(worksheet.columns.length).font = { bold: true };
    vatRow.getCell(worksheet.columns.length).alignment = { horizontal: 'right' };

    totalRow.eachCell((cell, colNumber) => {
      if (colNumber >= worksheet.columns.length - 1) {
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF0F172A' }
        };
        if (colNumber === worksheet.columns.length) {
          cell.numFmt = '#,##0.000';
          cell.alignment = { horizontal: 'right' };
        }
      }
    });

    // Write buffer and download
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${reportTab}_Detailed_Report.xlsx`;
    anchor.click();
    window.URL.revokeObjectURL(url);
  };

  const exportPDF = () => {
    const isSupplier = reportTab === 'supplier' || reportTab === 'customer';
    const isBrand = reportTab === 'brand';
    const doc = new jsPDF('l', 'mm', 'a4');
    doc.setFontSize(22);
    doc.setTextColor(15, 23, 42);
    doc.text(`${reportTab.toUpperCase()} WISE ${transactionType.toUpperCase()} REPORT`, 148.5, 15, { align: 'center' });
    
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text(`Period: ${startDate} to ${endDate}`, 14, 25);
    
    const filterName = selectedId === 'ALL' ? 'ALL' : entities.find(e => e.id === selectedId)?.name;
    doc.text(`Filter: ${filterName} [${transactionType.toUpperCase()}]`, 14, 30);
    
    if (isSupplier && selectedId !== 'ALL' && reportResults.length > 0) {
      doc.setFont("helvetica", "bold");
      doc.setTextColor(15, 23, 42);
      if (reportTab === 'supplier') {
        doc.text(`VAT TIN: ${reportResults[0].supplierVatTin || '-'}`, 14, 35);
      }
    }

    doc.setTextColor(100, 116, 139);
    doc.text(`Generated: ${new Date().toLocaleString()}`, 282, 30, { align: 'right' });

    let finalY = 35;

    if (isSupplier || isBrand) {
      doc.setFontSize(10);
      groupedResults.forEach((group: any, gIdx: number) => {
        if (gIdx > 0) {
          finalY += 10;
          if (finalY > 180) {
            doc.addPage();
            finalY = 20;
          }
        }

        doc.setFont("helvetica", "bold");
        doc.setTextColor(15, 23, 42);
        const groupTitle = (reportTab === 'supplier' || reportTab === 'customer') 
          ? `${group.supplierName}    ${group.supplierVatTin && group.supplierVatTin !== '-' ? `VAT TIN: ${group.supplierVatTin}` : ''}`
          : `${group.brandName}`;
        doc.text(groupTitle, 14, finalY);
        finalY += 5;

        const groupBody = group.items.map((r: any) => [
          r.date ? new Date(r.date).toLocaleDateString() : '-',
          r.reference || '-',
          r.name,
          r.uom || '-',
          r.quantity.toFixed(2),
          r.rate.toFixed(3),
          r.vatAmount.toFixed(3),
          r.amount.toFixed(3)
        ]);

        // Add subtotal row
        groupBody.push([
          { content: `TOTAL FOR ${group.supplierName || group.brandName}`, colSpan: 4, styles: { halign: 'right', fontStyle: 'bold', fillColor: [248, 250, 252] } },
          { content: group.totalQty.toFixed(2), styles: { halign: 'right', fontStyle: 'bold', fillColor: [248, 250, 252] } },
          { content: '', styles: { fillColor: [248, 250, 252] } }, // Rate column empty in subtotal
          { content: group.totalVat.toFixed(3), styles: { halign: 'right', fontStyle: 'bold', fillColor: [248, 250, 252] } },
          { content: group.totalAmt.toFixed(3), styles: { halign: 'right', fontStyle: 'bold', fillColor: [248, 250, 252] } }
        ] as any);

        autoTable(doc, {
          startY: finalY,
          head: [['Date', 'Reference', 'Item Name', 'UOM', 'Qty', 'Rate', 'VAT Amt', 'Total']],
          body: groupBody,
          theme: 'grid',
          headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8 },
          styles: { fontSize: 7, cellPadding: 2 },
          columnStyles: {
            4: { halign: 'right' },
            5: { halign: 'right' },
            6: { halign: 'right' },
            7: { halign: 'right' }
          }
        });
        finalY = (doc as any).lastAutoTable.finalY;
      });
      finalY += 10;
    } else {
      const body = reportResults.map((r, index) => [
        (index + 1).toString(),
        r.barcode || '-',
        r.name,
        r.uom || '-',
        r.quantity.toFixed(2),
        r.rate.toFixed(3),
        "5%",
        r.vatAmount.toFixed(3),
        r.amount.toFixed(3)
      ]);

      autoTable(doc, {
        startY: 35,
        head: [['S.No', 'Barcode', 'Item Name', 'UOM', 'Qty', 'Rate', 'VAT %', 'VAT Amt', 'Total']],
        body: body,
        theme: 'grid',
        headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 9 },
        styles: { fontSize: 8, cellPadding: 2 },
        columnStyles: {
          0: { halign: 'center' },
          1: { cellWidth: 30 },
          4: { halign: 'right' },
          5: { halign: 'right' },
          6: { halign: 'center' },
          7: { halign: 'right' },
          8: { halign: 'right', fontStyle: 'bold' }
        }
      });
      finalY = (doc as any).lastAutoTable.finalY + 10;
    }

    const totalVat = reportResults.reduce((sum, r) => sum + r.vatAmount, 0);
    const totalAmt = reportResults.reduce((sum, r) => sum + r.amount, 0);

    if (finalY > 180) {
      doc.addPage();
      finalY = 20;
    }
    
    // Summary Boxes at the bottom
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(248, 250, 252);
    
    // Total VAT Box
    doc.rect(180, finalY, 50, 15, 'FD');
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(8);
    doc.text("TOTAL VAT", 185, finalY + 5);
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.text(formatCurrency(totalVat), 185, finalY + 11);

    // Total Amount Box
    doc.setFillColor(15, 23, 42);
    doc.rect(235, finalY, 50, 15, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8);
    doc.text("TOTAL AMOUNT", 240, finalY + 5);
    doc.setFontSize(12);
    doc.text(formatCurrency(totalAmt), 240, finalY + 11);

    doc.save(`${reportTab}_Detailed_Report.pdf`);
  };

  return (
    <div className="h-full flex flex-col p-8 bg-[#c9d5e4] overflow-hidden">
      <div className="flex justify-between items-center mb-8 shrink-0">
        <div>
          <h1 className="text-[28px] font-black tracking-tighter uppercase italic serif-italic text-slate-900 leading-none">All Reports</h1>
          <p className="text-[10px] font-black opacity-30 uppercase tracking-[0.2em] mt-2">Analytical Performance Matrix & Insights</p>
        </div>
        
        <div className="flex gap-3">
          <button 
            disabled={reportResults.length === 0}
            onClick={exportExcel}
            className="group px-4 py-3 bg-[#00a63e] border-2 border-[#00a63e] text-white transition-all cursor-pointer shadow-sm flex items-center gap-2 text-[10px] uppercase font-black disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <FileSpreadsheet size={16} className="group-hover:scale-110 transition-transform" />
            Excel Export
          </button>
          <button 
            disabled={reportResults.length === 0}
            onClick={exportPDF}
            className="group px-4 py-3 bg-[#f91a11] border-2 border-[#f91a11] text-white transition-all cursor-pointer shadow-sm flex items-center gap-2 text-[10px] uppercase font-black disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <Printer size={16} className="group-hover:scale-110 transition-transform" />
            Print Report
          </button>
        </div>
      </div>

      <div className="bg-white border-2 border-slate-200 p-8 shadow-sm rounded-sm mb-6 shrink-0">
        <div className="flex gap-4 mb-10">
          <button 
            onClick={() => { setReportTab('item'); setSelectedId('ALL'); setReportResults([]); }}
            className={cn(
              "flex-1 py-4 text-[12px] font-black uppercase tracking-widest border-2 transition-all flex items-center justify-center gap-3",
              reportTab === 'item' ? "bg-slate-900 text-white border-slate-900 shadow-md" : "bg-white text-slate-400 border-[#96afc8] hover:border-slate-300"
            )}
          >
            <Package size={18} />
            Item Wise Report
          </button>
          <button 
            onClick={() => { setReportTab('brand'); setSelectedId('ALL'); setReportResults([]); }}
            className={cn(
              "flex-1 py-4 text-[12px] font-black uppercase tracking-widest border-2 transition-all flex items-center justify-center gap-3",
              reportTab === 'brand' ? "bg-slate-900 text-white border-slate-900 shadow-md" : "bg-white text-slate-400 border-[#96afc8] hover:border-slate-300"
            )}
          >
            <Bookmark size={18} />
            Brand Wise Report
          </button>
          <button 
            onClick={() => { setReportTab('supplier'); setSelectedId('ALL'); setTransactionType('purchases'); setReportResults([]); }}
            className={cn(
              "flex-1 py-4 text-[12px] font-black uppercase tracking-widest border-2 transition-all flex items-center justify-center gap-3",
              reportTab === 'supplier' ? "bg-slate-900 text-white border-slate-900 shadow-md" : "bg-white text-slate-400 border-[#96afc8] hover:border-slate-300"
            )}
          >
            <Truck size={18} />
            Supplier Wise Report
          </button>
          <button 
            onClick={() => { setReportTab('customer'); setSelectedId('ALL'); setTransactionType('sales'); setReportResults([]); }}
            className={cn(
              "flex-1 py-4 text-[12px] font-black uppercase tracking-widest border-2 transition-all flex items-center justify-center gap-3",
              reportTab === 'customer' ? "bg-slate-900 text-white border-slate-900 shadow-md" : "bg-white text-slate-400 border-[#96afc8] hover:border-slate-300"
            )}
          >
            <Plus size={18} />
            Customer Wise Report
          </button>
        </div>

        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="space-y-2">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
                <Filter size={12} />
                Filter By {reportTab === 'item' ? 'Product' : (reportTab === 'supplier' ? 'Supplier' : (reportTab === 'brand' ? 'Brand' : 'Customer'))}
              </label>
              <select 
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                className="w-full p-4 bg-slate-50 border-2 border-[#96afc8] text-sm font-black uppercase outline-none focus:border-slate-900 focus:bg-white transition-all rounded-md"
              >
                <option value="ALL">-- ALL {reportTab === 'item' ? 'ITEMS' : (reportTab === 'supplier' ? 'SUPPLIERS' : (reportTab === 'brand' ? 'BRANDS' : 'CUSTOMERS'))} --</option>
                {entities.map(e => (
                  <option key={e.id} value={e.id}>{e.name}</option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
                <Layers size={12} />
                Report Category
              </label>
              <select 
                value={transactionType}
                onChange={(e) => setTransactionType(e.target.value as any)}
                className="w-full p-4 bg-slate-50 border-2 border-slate-100 text-sm font-black uppercase outline-none focus:border-slate-900 focus:bg-white transition-all rounded-md cursor-pointer"
              >
                {(reportTab === 'item' || reportTab === 'brand') && (
                  <>
                    <option value="sales">Sales (Invoices)</option>
                    <option value="purchases">Purchases (Stock In)</option>
                    <option value="sales-return">Sales Returns</option>
                    <option value="purchase-return">Purchase Returns</option>
                  </>
                )}
                {reportTab === 'supplier' && (
                  <>
                    <option value="purchases">Purchases (Stock In)</option>
                    <option value="purchase-return">Purchase Returns</option>
                  </>
                )}
                {reportTab === 'customer' && (
                  <>
                    <option value="sales">Sales (Invoices)</option>
                    <option value="sales-return">Sales Returns</option>
                  </>
                )}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-12 gap-6 items-end pt-4 border-t-2 border-slate-50">
            <div className="col-span-12 md:col-span-3 space-y-2">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
                <Calendar size={12} />
                From Date
              </label>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full p-4 bg-slate-50 border-2 border-slate-100 text-sm font-black outline-none focus:border-slate-900 transition-all rounded-md" />
            </div>

            <div className="col-span-12 md:col-span-3 space-y-2">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
                <Calendar size={12} />
                To Date
              </label>
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full p-4 bg-slate-50 border-2 border-slate-100 text-sm font-black outline-none focus:border-slate-900 transition-all rounded-md" />
            </div>

            <div className="col-span-12 md:col-span-6">
              <button 
                onClick={generateReport}
                disabled={loading}
                className="w-full py-5 bg-slate-900 text-white text-[12px] font-black uppercase tracking-[0.2em] hover:bg-slate-800 transition-all flex items-center justify-center gap-3 rounded-md shadow-xl disabled:opacity-50 active:scale-[0.98]"
              >
                {loading ? 'Synthesizing...' : 'Generate Report'}
                {!loading && <BarChart3 size={18} />}
              </button>
            </div>
          </div>
        </div>
      </div>


      <div className="flex-1 bg-white border-2 border-slate-200 overflow-hidden flex flex-col shadow-sm rounded-sm relative mt-4">
        {reportResults.length > 0 && (
          <div className="bg-[#0c211a] border-t-4 border-blue-600 p-6 flex flex-col md:flex-row items-center justify-between shrink-0 gap-6">
            <div className="flex flex-wrap items-center gap-10">
              <div className="space-y-1">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Aggregate Valuation</p>
                <p className="text-3xl font-black text-white tracking-tighter mono">{formatCurrency(reportResults.reduce((s, r) => s + r.amount, 0))}</p>
              </div>
              <div className="hidden md:block w-px h-12 bg-white/10" />
              <div className="space-y-1">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">VAT Contribution</p>
                <p className="text-2xl font-black text-blue-400 mono">{formatCurrency(reportResults.reduce((s, r) => s + r.vatAmount, 0))}</p>
              </div>
              <div className="hidden md:block w-px h-12 bg-white/10" />
              <div className="space-y-1">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Units Processed</p>
                <p className="text-2xl font-black text-slate-300 mono">{reportResults.reduce((s, r) => s + r.quantity, 0).toFixed(2)}</p>
              </div>
            </div>
            
            <div className="flex gap-4">
              <button 
                onClick={exportExcel}
                className="px-8 py-4 bg-green-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-green-700 transition-all flex items-center gap-3 rounded-lg shadow-lg active:scale-95"
              >
                <FileSpreadsheet size={20} />
                Excel Export
              </button>
              <button 
                onClick={exportPDF}
                className="px-8 py-4 bg-red-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-red-700 transition-all flex items-center gap-3 rounded-lg shadow-lg active:scale-95"
              >
                <Printer size={20} />
                Print Report
              </button>
            </div>
          </div>
        )}
        <div className="overflow-x-auto overflow-y-auto h-full custom-scrollbar p-6">
          <table className="w-full text-left border-collapse min-w-[800px]">
            <thead className="sticky top-0 z-10 shadow-sm">
              <tr className="bg-slate-50 border-b-2 border-slate-100">
                {reportTab === 'supplier' || reportTab === 'brand' || reportTab === 'customer' ? (
                  <>
                    <th className="px-6 py-5 text-[11px] font-black text-slate-400 uppercase tracking-widest">Date</th>
                    <th className="px-6 py-5 text-[11px] font-black text-slate-400 uppercase tracking-widest">Reference</th>
                    <th className="px-6 py-5 text-[11px] font-black text-slate-400 uppercase tracking-widest">Item Name</th>
                    <th className="px-6 py-5 text-[11px] font-black text-slate-400 uppercase tracking-widest text-center">Rate</th>
                    <th className="px-6 py-5 text-[11px] font-black text-slate-400 uppercase tracking-widest text-center">VAT Amt</th>
                    <th className="px-6 py-5 text-[11px] font-black text-slate-400 uppercase tracking-widest text-center">Qty</th>
                    <th className="px-6 py-5 text-[11px] font-black text-slate-800 uppercase tracking-widest text-right bg-slate-100/50">Total</th>
                  </>
                ) : (
                  <>
                    <th className="px-6 py-5 text-[11px] font-black text-slate-400 uppercase tracking-widest">S.No</th>
                    <th className="px-6 py-5 text-[11px] font-black text-slate-400 uppercase tracking-widest">Barcode</th>
                    <th className="px-6 py-5 text-[11px] font-black text-slate-400 uppercase tracking-widest">Item Name & UOM</th>
                    <th className="px-6 py-5 text-[11px] font-black text-slate-400 uppercase tracking-widest text-center">Avg Rate</th>
                    <th className="px-6 py-5 text-[11px] font-black text-slate-400 uppercase tracking-widest text-center">VAT Amt</th>
                    <th className="px-6 py-5 text-[11px] font-black text-slate-400 uppercase tracking-widest text-center">Qty</th>
                    <th className="px-6 py-5 text-[11px] font-black text-slate-800 uppercase tracking-widest text-right bg-slate-100/50">Total</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {reportResults.length === 0 && !loading && (
                <tr>
                  <td colSpan={7} className="px-6 py-32 text-center">
                    <div className="flex flex-col items-center opacity-30">
                      <div className="w-20 h-20 bg-slate-100 rounded-full flex items-center justify-center mb-6">
                        <TrendingUp size={32} />
                      </div>
                      <p className="serif-italic italic text-2xl text-slate-900 tracking-tight">Analytical engine idle. Execute query to proceed.</p>
                      <p className="text-[11px] font-black uppercase tracking-[0.3em] mt-4 text-slate-400">Data visualization requires parameter input</p>
                    </div>
                  </td>
                </tr>
              )}

              {reportTab === 'supplier' || reportTab === 'brand' || reportTab === 'customer' ? (
                groupedResults.map((group: any, gIdx: number) => (
                  <React.Fragment key={`${group.supplierName || group.brandName}-${gIdx}`}>
                    <tr className="bg-slate-50 border-t-2 border-slate-200">
                      <td colSpan={7} className="px-6 py-4">
                        <div className="flex items-center gap-4">
                          <span className="text-[15px] font-black text-slate-950 uppercase tracking-tight">{group.supplierName || group.brandName}</span>
                          {group.supplierVatTin && group.supplierVatTin !== '-' && (
                            <span className="px-3 py-1 bg-slate-200 text-slate-600 text-[10px] font-black tracking-widest uppercase rounded-full">VAT TIN: {group.supplierVatTin}</span>
                          )}
                        </div>
                      </td>
                    </tr>
                    {group.items.map((row: any, rIdx: number) => (
                      <tr key={`${row.id}-${rIdx}`} className="hover:bg-slate-50/80 transition-colors group border-b border-slate-100">
                        <td className="px-6 py-5 text-[10px] font-bold text-slate-400">{row.date ? new Date(row.date).toLocaleDateString() : '-'}</td>
                        <td className="px-6 py-5 text-xs font-black mono text-slate-600">{row.reference}</td>
                        <td className="px-6 py-5">
                          <div className="flex flex-col">
                            <span className="text-[13px] font-black text-slate-900 uppercase tracking-tighter">{row.name}</span>
                            <span className="text-[9px] font-bold text-slate-400 uppercase">{row.barcode} / {row.uom}</span>
                          </div>
                        </td>
                        <td className="px-6 py-5 text-center text-xs font-black mono text-slate-600">{row.rate.toFixed(3)}</td>
                        <td className="px-6 py-5 text-center text-xs font-black mono text-slate-400">{formatCurrency(row.vatAmount)}</td>
                        <td className="px-6 py-5 text-center text-xs font-black mono text-slate-600">{row.quantity}</td>
                        <td className="px-6 py-5 text-right text-[14px] font-black mono text-slate-900 bg-slate-50/50 group-hover:bg-slate-100 transition-colors">
                          {formatCurrency(row.amount)}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-slate-100/30 font-black border-b-2 border-slate-200">
                      <td colSpan={4} className="px-6 py-3 text-right text-[10px] uppercase text-slate-400 tracking-widest">
                        Sub-Total for {group.supplierName || group.brandName}
                      </td>
                      <td className="px-6 py-3 text-center text-xs mono text-slate-600">{formatCurrency(group.totalVat)}</td>
                      <td className="px-6 py-3 text-center text-xs mono text-slate-600">{group.totalQty.toFixed(2)}</td>
                      <td className="px-6 py-3 text-right text-[15px] mono text-slate-950">{formatCurrency(group.totalAmt)}</td>
                    </tr>
                  </React.Fragment>
                ))
              ) : (
                reportResults.map((row, index) => (
                  <tr key={`${row.id}-${index}`} className="hover:bg-slate-50/80 transition-colors group border-b border-slate-100">
                    <td className="px-6 py-5">
                      <span className="text-[10px] font-black text-slate-400">{index + 1}</span>
                    </td>
                    <td className="px-6 py-5 text-xs font-bold mono text-slate-400 truncate max-w-[120px]">{row.barcode || '-'}</td>
                    <td className="px-6 py-5">
                      <div className="flex flex-col">
                        <span className="text-[13px] font-black text-slate-900 uppercase tracking-tighter">{row.name}</span>
                        <span className="text-[9px] font-bold text-slate-400 uppercase">{row.uom}</span>
                      </div>
                    </td>
                    <td className="px-6 py-5 text-center text-xs font-black mono text-slate-600">{row.rate.toFixed(3)}</td>
                    <td className="px-6 py-5 text-center text-xs font-black mono text-slate-400">{formatCurrency(row.vatAmount)}</td>
                    <td className="px-6 py-5 text-center text-xs font-black mono text-slate-600">{row.quantity}</td>
                    <td className="px-6 py-5 text-right text-[14px] font-black mono text-slate-900 bg-slate-50/50 group-hover:bg-slate-100 transition-colors">
                      {formatCurrency(row.amount)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          {reportResults.length > 0 && (
            <div className="mt-12 mb-8 flex flex-col md:flex-row justify-end items-center gap-6 border-t-2 border-slate-50 pt-12">
              <div className="bg-white border-2 border-slate-200 p-8 rounded-xl flex flex-col min-w-[280px] shadow-sm">
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2">TOTAL VAT ACCUMULATED</span>
                <span className="text-3xl font-black text-slate-900 mono">OMR {reportResults.reduce((s, r) => s + r.vatAmount, 0).toFixed(3)}</span>
              </div>
              <div className="bg-slate-900 p-8 rounded-xl flex flex-col min-w-[320px] shadow-2xl relative overflow-hidden group">
                <div className="absolute top-0 right-0 w-32 h-32 bg-blue-600/20 rounded-full -mr-16 -mt-16 animate-pulse" />
                <span className="text-[10px] font-black text-blue-400 uppercase tracking-[0.2em] mb-2 relative z-10">NET AGGREGATE AMOUNT</span>
                <span className="text-4xl font-black text-white tracking-tighter mono relative z-10">OMR {reportResults.reduce((s, r) => s + r.amount, 0).toFixed(3)}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
