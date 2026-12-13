import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BarChart3,
  Store,
  UtensilsCrossed,
  Users,
  ReceiptText,
  Plus,
  Search,
  Edit2,
  Trash2,
  ArrowRight,
  LogOut,
  RefreshCw,
  Download,
  Printer,
  Check,
  X,
  AlertTriangle,
  Eye,
  EyeOff,
  Loader2,
  FolderPlus,
  Power,
  RotateCcw,
} from 'lucide-react';
import { Attendant, Business, Category, Order, Product, SystemUser } from '../../types';
import { supabaseService } from '../../services/supabaseService';
import { PrintFoodLogo } from '../common/PrintFoodLogo';
import { printMasterSettlementOnStone } from '../../lib/stoneSmartPos';

export type MasterSection = 'overview' | 'businesses' | 'products' | 'attendants' | 'orders';
type MasterPeriod = 'dia' | 'turno_manha' | 'turno_tarde' | 'turno_noite' | 'semana' | 'mes' | 'tudo';

interface MasterAdminPanelProps {
  businesses: Business[];
  currentUser: SystemUser;
  onBusinessesChange: (businesses: Business[]) => void;
  onSelectBusiness: (business: Business) => void;
  onLogout: () => void;
}

const TAX_STORAGE_KEY = 'printfood_master_tax_percent';
const COMMISSION_STORAGE_KEY = 'printfood_master_commission_percent';
const LEGACY_FEE_STORAGE_KEY = 'printfood_master_fee_percent';
const FEE_BASE_STORAGE_KEY = 'printfood_master_fee_base';

const formatMoney = (val: number) => `R$ ${val.toFixed(2).replace('.', ',')}`;

export const MasterAdminPanel: React.FC<MasterAdminPanelProps> = ({
  businesses,
  currentUser,
  onBusinessesChange,
  onSelectBusiness,
  onLogout,
}) => {
  const [section, setSection] = useState<MasterSection>('overview');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Master data across all businesses
  const [allBusinesses, setAllBusinesses] = useState<Business[]>(businesses);
  const [allOrders, setAllOrders] = useState<Order[]>([]);
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [allCategories, setAllCategories] = useState<Category[]>([]);
  const [allAttendants, setAllAttendants] = useState<Attendant[]>([]);

  // Inline feedback banner
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const notify = (text: string, type: 'success' | 'error' = 'success') => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback(prev => (prev?.text === text ? null : prev));
    }, 4000);
  };

  // Global / section filters
  const [selectedBusinessFilter, setSelectedBusinessFilter] = useState<string>('all');
  const [period, setPeriod] = useState<MasterPeriod>('dia');
  const [businessSearch, setBusinessSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [productStatusFilter, setProductStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');
  const [attendantSearch, setAttendantSearch] = useState('');
  const [attendantRoleFilter, setAttendantRoleFilter] = useState<'all' | 'caixa' | 'atendente'>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'todos' | 'approved' | 'pending' | 'cancelled'>('todos');

  // Settlement fees
  const [taxPercent, setTaxPercent] = useState<number>(() => {
    const saved = localStorage.getItem(TAX_STORAGE_KEY);
    return saved ? Math.max(0, Math.min(100, Number(saved) || 0)) : 0;
  });
  const [commissionPercent, setCommissionPercent] = useState<number>(() => {
    const saved = localStorage.getItem(COMMISSION_STORAGE_KEY) ?? localStorage.getItem(LEGACY_FEE_STORAGE_KEY);
    return saved ? Math.max(0, Math.min(100, Number(saved) || 0)) : 0;
  });
  const [feeBase, setFeeBase] = useState<'stone' | 'gross'>(() => {
    const saved = localStorage.getItem(FEE_BASE_STORAGE_KEY);
    return saved === 'gross' ? 'gross' : 'stone';
  });

  useEffect(() => {
    localStorage.setItem(TAX_STORAGE_KEY, String(taxPercent));
  }, [taxPercent]);
  useEffect(() => {
    localStorage.setItem(COMMISSION_STORAGE_KEY, String(commissionPercent));
  }, [commissionPercent]);
  useEffect(() => {
    localStorage.setItem(FEE_BASE_STORAGE_KEY, feeBase);
  }, [feeBase]);

  // Modal: Create / Edit Business
  const [businessModalOpen, setBusinessModalOpen] = useState(false);
  const [editingBusiness, setEditingBusiness] = useState<Business | null>(null);
  const [bizForm, setBizForm] = useState({
    name: '',
    owner_email: '',
    access_password: '',
    phone: '',
    document: '',
    stone_code: '',
  });
  const [showBizPass, setShowBizPass] = useState(false);
  const [savingBiz, setSavingBiz] = useState(false);
  const [bizError, setBizError] = useState<string | null>(null);

  // Modal: Create / Edit Category
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [catForm, setCatForm] = useState({
    business_id: '',
    name: '',
    display_order: 1,
    active: true,
  });
  const [savingCat, setSavingCat] = useState(false);

  // Modal: Create / Edit Product
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [prodForm, setProdForm] = useState({
    business_id: '',
    category_id: '',
    name: '',
    price: '',
    description: '',
    display_order: 1,
    active: true,
  });
  const [savingProd, setSavingProd] = useState(false);
  const [prodError, setProdError] = useState<string | null>(null);

  // Modal: Create / Edit Attendant
  const [attendantModalOpen, setAttendantModalOpen] = useState(false);
  const [editingAttendant, setEditingAttendant] = useState<Attendant | null>(null);
  const [attForm, setAttForm] = useState({
    business_id: '',
    name: '',
    email: '',
    password: '',
    code: '01',
    role: 'atendente' as 'caixa' | 'atendente',
    active: true,
  });
  const [showAttPass, setShowAttPass] = useState(false);
  const [savingAtt, setSavingAtt] = useState(false);
  const [attError, setAttError] = useState<string | null>(null);

  // Modal: Unified Delete / Cancel Confirmation
  const [confirmAction, setConfirmAction] = useState<{
    type: 'delete_business' | 'delete_category' | 'delete_product' | 'delete_attendant' | 'cancel_order' | 'delete_order';
    id: string;
    title: string;
    description: string;
    confirmLabel: string;
  } | null>(null);
  const [processingConfirm, setProcessingConfirm] = useState(false);

  const loadMasterData = async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const [bizRes, ordersData, prodsData, catsData, attsData] = await Promise.all([
        supabaseService.listBusinesses(),
        supabaseService.getAllOrdersForMaster(),
        supabaseService.getAllProductsForMaster(),
        supabaseService.getAllCategoriesForMaster(),
        supabaseService.getAllAttendantsForMaster(),
      ]);
      const loadedBusinesses = bizRes.data || [];
      setAllBusinesses(loadedBusinesses);
      onBusinessesChange(loadedBusinesses);
      setAllOrders(ordersData);
      setAllProducts(prodsData);
      setAllCategories(catsData);
      setAllAttendants(attsData);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadMasterData(false);
  }, []);

  const businessMap = useMemo(() => {
    const map = new Map<string, Business>();
    allBusinesses.forEach(b => map.set(b.id, b));
    return map;
  }, [allBusinesses]);

  const categoryMap = useMemo(() => {
    const map = new Map<string, Category>();
    allCategories.forEach(c => map.set(c.id, c));
    return map;
  }, [allCategories]);

  // Period matching helper
  const matchesPeriod = (o: Order) => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const oDate = new Date(o.created_at || Date.now());
    const oTime = oDate.getTime();
    const oHour = oDate.getHours();

    switch (period) {
      case 'dia':
        return oTime >= todayStart;
      case 'turno_manha':
        return oTime >= todayStart && oHour >= 6 && oHour < 14;
      case 'turno_tarde':
        return oTime >= todayStart && oHour >= 14 && oHour < 22;
      case 'turno_noite':
        return oTime >= todayStart && (oHour >= 22 || oHour < 6);
      case 'semana':
        return oTime >= todayStart - 7 * 24 * 60 * 60 * 1000;
      case 'mes':
        return oTime >= new Date(now.getFullYear(), now.getMonth(), 1).getTime();
      case 'tudo':
      default:
        return true;
    }
  };

  const getPeriodLabel = () => {
    switch (period) {
      case 'dia': return 'Hoje';
      case 'turno_manha': return 'Turno Manhã (06h - 14h)';
      case 'turno_tarde': return 'Turno Tarde (14h - 22h)';
      case 'turno_noite': return 'Turno Noite (22h - 06h)';
      case 'semana': return 'Últimos 7 dias';
      case 'mes': return 'Mês Atual';
      case 'tudo': return 'Todo o Período';
    }
  };

  // Approved orders in selected period (+ optional store filter for Overview)
  const approvedPeriodOrders = useMemo(() => {
    return allOrders.filter(o => {
      if (o.order_status === 'cancelado' || o.payment_status !== 'approved') return false;
      if (!matchesPeriod(o)) return false;
      if (selectedBusinessFilter !== 'all' && o.business_id !== selectedBusinessFilter) return false;
      return true;
    });
  }, [allOrders, period, selectedBusinessFilter]);

  const settlementRows = useMemo(() => {
    const targetBusinesses =
      selectedBusinessFilter === 'all'
        ? allBusinesses
        : allBusinesses.filter(b => b.id === selectedBusinessFilter);

    const map = new Map<
      string,
      {
        business: Business;
        ordersCount: number;
        gross: number;
        stone: number;
        cash: number;
        tax: number;
        commission: number;
        netPayout: number;
      }
    >();

    targetBusinesses.forEach(b => {
      map.set(b.id, {
        business: b,
        ordersCount: 0,
        gross: 0,
        stone: 0,
        cash: 0,
        tax: 0,
        commission: 0,
        netPayout: 0,
      });
    });

    approvedPeriodOrders.forEach(o => {
      let entry = map.get(o.business_id);
      if (!entry) {
        entry = {
          business: {
            id: o.business_id,
            name: `Loja ${o.business_id.slice(0, 6)}`,
            document: null,
            phone: null,
            created_at: o.created_at,
          },
          ordersCount: 0,
          gross: 0,
          stone: 0,
          cash: 0,
          tax: 0,
          commission: 0,
          netPayout: 0,
        };
        map.set(o.business_id, entry);
      }
      entry.ordersCount += 1;
      entry.gross += o.total;
      if (o.payment_method === 'dinheiro') entry.cash += o.total;
      else entry.stone += o.total;
    });

    return Array.from(map.values())
      .map(r => {
        const baseAmount = feeBase === 'gross' ? r.gross : r.stone;
        const tax = (baseAmount * taxPercent) / 100;
        const commission = (baseAmount * commissionPercent) / 100;
        const netPayout = r.stone - tax - commission;
        return { ...r, tax, commission, netPayout };
      })
      .sort((a, b) => b.gross - a.gross);
  }, [allBusinesses, approvedPeriodOrders, taxPercent, commissionPercent, feeBase, selectedBusinessFilter]);

  const totals = useMemo(() => {
    return settlementRows.reduce(
      (acc, r) => {
        acc.ordersCount += r.ordersCount;
        acc.gross += r.gross;
        acc.stone += r.stone;
        acc.cash += r.cash;
        acc.tax += r.tax;
        acc.commission += r.commission;
        acc.netPayout += r.netPayout;
        return acc;
      },
      { ordersCount: 0, gross: 0, stone: 0, cash: 0, tax: 0, commission: 0, netPayout: 0 }
    );
  }, [settlementRows]);

  const paymentBreakdown = useMemo(() => {
    return approvedPeriodOrders.reduce((acc: Record<string, { count: number; total: number }>, o) => {
      const m = o.payment_method || 'outros';
      if (!acc[m]) acc[m] = { count: 0, total: 0 };
      acc[m].count += 1;
      acc[m].total += o.total;
      return acc;
    }, {});
  }, [approvedPeriodOrders]);

  // Filtered businesses list
  const filteredBusinesses = useMemo(() => {
    const q = businessSearch.trim().toLowerCase();
    return allBusinesses.filter(b => {
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        (b.owner_email && b.owner_email.toLowerCase().includes(q)) ||
        (b.document && b.document.toLowerCase().includes(q)) ||
        (b.stone_code && b.stone_code.toLowerCase().includes(q)) ||
        (b.phone && b.phone.toLowerCase().includes(q))
      );
    });
  }, [allBusinesses, businessSearch]);

  // Filtered categories & products
  const visibleCategories = useMemo(() => {
    return allCategories.filter(
      c => selectedBusinessFilter === 'all' || c.business_id === selectedBusinessFilter
    );
  }, [allCategories, selectedBusinessFilter]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return allProducts.filter(p => {
      if (selectedBusinessFilter !== 'all' && p.business_id !== selectedBusinessFilter) return false;
      if (selectedCategoryFilter !== 'all' && p.category_id !== selectedCategoryFilter) return false;
      if (productStatusFilter === 'active' && !p.active) return false;
      if (productStatusFilter === 'inactive' && p.active) return false;
      if (q) {
        const bizName = businessMap.get(p.business_id)?.name.toLowerCase() || '';
        const match =
          p.name.toLowerCase().includes(q) ||
          (p.description && p.description.toLowerCase().includes(q)) ||
          bizName.includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [allProducts, selectedBusinessFilter, selectedCategoryFilter, productStatusFilter, productSearch, businessMap]);

  // Filtered attendants
  const filteredAttendants = useMemo(() => {
    const q = attendantSearch.trim().toLowerCase();
    return allAttendants.filter(a => {
      if (selectedBusinessFilter !== 'all' && a.business_id !== selectedBusinessFilter) return false;
      if (attendantRoleFilter !== 'all' && a.role !== attendantRoleFilter) return false;
      if (q) {
        const bizName = businessMap.get(a.business_id)?.name.toLowerCase() || '';
        const match =
          a.name.toLowerCase().includes(q) ||
          (a.email && a.email.toLowerCase().includes(q)) ||
          (a.code && a.code.toLowerCase().includes(q)) ||
          bizName.includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [allAttendants, selectedBusinessFilter, attendantRoleFilter, attendantSearch, businessMap]);

  // Filtered orders for audit table
  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return allOrders.filter(o => {
      if (selectedBusinessFilter !== 'all' && o.business_id !== selectedBusinessFilter) return false;
      if (!matchesPeriod(o)) return false;

      const isCancelled = o.order_status === 'cancelado' || o.payment_status === 'cancelled';
      if (orderStatusFilter === 'approved' && (isCancelled || o.payment_status !== 'approved')) return false;
      if (orderStatusFilter === 'pending' && (isCancelled || o.payment_status !== 'pending')) return false;
      if (orderStatusFilter === 'cancelled' && !isCancelled) return false;

      if (q) {
        const bizName = businessMap.get(o.business_id)?.name.toLowerCase() || '';
        const match =
          o.ticket_number.toLowerCase().includes(q) ||
          (o.customer_name && o.customer_name.toLowerCase().includes(q)) ||
          (o.attendant_name && o.attendant_name.toLowerCase().includes(q)) ||
          (o.stone_atk && o.stone_atk.toLowerCase().includes(q)) ||
          bizName.includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [allOrders, selectedBusinessFilter, period, orderStatusFilter, orderSearch, businessMap]);

  // Stats per business helper
  const statsByBusiness = useMemo(() => {
    const stats = new Map<string, { products: number; attendants: number; orders: number; revenue: number }>();
    allBusinesses.forEach(b => stats.set(b.id, { products: 0, attendants: 0, orders: 0, revenue: 0 }));
    allProducts.forEach(p => {
      const s = stats.get(p.business_id);
      if (s) s.products += 1;
    });
    allAttendants.forEach(a => {
      const s = stats.get(a.business_id);
      if (s) s.attendants += 1;
    });
    allOrders.forEach(o => {
      if (o.order_status !== 'cancelado' && o.payment_status === 'approved') {
        const s = stats.get(o.business_id);
        if (s) {
          s.orders += 1;
          s.revenue += o.total;
        }
      }
    });
    return stats;
  }, [allBusinesses, allProducts, allAttendants, allOrders]);

  // ------------------------------
  // BUSINESS CRUD HANDLERS
  // ------------------------------
  const openCreateBusinessModal = () => {
    setEditingBusiness(null);
    setBizForm({
      name: '',
      owner_email: '',
      access_password: '',
      phone: '',
      document: '',
      stone_code: '',
    });
    setShowBizPass(false);
    setBizError(null);
    setBusinessModalOpen(true);
  };

  const openEditBusinessModal = (b: Business) => {
    setEditingBusiness(b);
    setBizForm({
      name: b.name || '',
      owner_email: b.owner_email || '',
      access_password: '',
      phone: b.phone || '',
      document: b.document || '',
      stone_code: b.stone_code || '',
    });
    setShowBizPass(false);
    setBizError(null);
    setBusinessModalOpen(true);
  };

  const handleSaveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bizForm.name.trim()) {
      setBizError('Informe o nome do restaurante.');
      return;
    }
    if (!bizForm.owner_email.trim()) {
      setBizError('Informe o e-mail de login do gestor da loja.');
      return;
    }
    if (!editingBusiness && bizForm.access_password.trim().length < 4) {
      setBizError('A senha inicial da loja deve ter pelo menos 4 caracteres.');
      return;
    }
    if (editingBusiness && bizForm.access_password.trim() && bizForm.access_password.trim().length < 4) {
      setBizError('A nova senha deve ter pelo menos 4 caracteres.');
      return;
    }

    setSavingBiz(true);
    setBizError(null);
    try {
      if (editingBusiness) {
        const updated = await supabaseService.updateBusiness({
          ...editingBusiness,
          name: bizForm.name.trim(),
          owner_email: bizForm.owner_email.trim().toLowerCase(),
          access_password: bizForm.access_password.trim()
            ? bizForm.access_password.trim()
            : editingBusiness.access_password || null,
          phone: bizForm.phone.trim() || null,
          document: bizForm.document.trim() || null,
          stone_code: bizForm.stone_code.trim() || null,
        });
        setAllBusinesses(prev => {
          const next = prev.map(b => (b.id === updated.id ? updated : b));
          onBusinessesChange(next);
          return next;
        });
        setBusinessModalOpen(false);
        notify(`Empresa "${updated.name}" atualizada.`);
      } else {
        const { data, error } = await supabaseService.createBusiness({
          name: bizForm.name,
          owner_email: bizForm.owner_email,
          access_password: bizForm.access_password,
          phone: bizForm.phone,
          document: bizForm.document,
          stone_code: bizForm.stone_code,
        });
        if (error || !data) {
          setBizError(error?.message || 'Não foi possível cadastrar a empresa.');
          return;
        }
        setAllBusinesses(prev => {
          const next = [...prev, data];
          onBusinessesChange(next);
          return next;
        });
        setBusinessModalOpen(false);
        notify(`Empresa "${data.name}" cadastrada com sucesso.`);
      }
    } finally {
      setSavingBiz(false);
    }
  };

  // ------------------------------
  // CATEGORY CRUD HANDLERS
  // ------------------------------
  const openCreateCategoryModal = () => {
    const defaultBizId =
      selectedBusinessFilter !== 'all' ? selectedBusinessFilter : allBusinesses[0]?.id || '';
    if (!defaultBizId) {
      notify('Cadastre uma empresa antes de criar categorias.', 'error');
      return;
    }
    setEditingCategory(null);
    setCatForm({
      business_id: defaultBizId,
      name: '',
      display_order: allCategories.filter(c => c.business_id === defaultBizId).length + 1,
      active: true,
    });
    setCategoryModalOpen(true);
  };

  const openEditCategoryModal = (cat: Category) => {
    setEditingCategory(cat);
    setCatForm({
      business_id: cat.business_id,
      name: cat.name,
      display_order: cat.display_order,
      active: cat.active,
    });
    setCategoryModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catForm.business_id || !catForm.name.trim()) return;
    setSavingCat(true);
    try {
      const saved = await supabaseService.saveCategory({
        id: editingCategory?.id,
        business_id: catForm.business_id,
        name: catForm.name.trim(),
        display_order: Number(catForm.display_order) || 1,
        active: catForm.active,
      });
      setAllCategories(prev =>
        editingCategory ? prev.map(c => (c.id === saved.id ? saved : c)) : [...prev, saved]
      );
      setCategoryModalOpen(false);
      notify(editingCategory ? 'Categoria atualizada.' : 'Categoria criada.');
    } finally {
      setSavingCat(false);
    }
  };

  // ------------------------------
  // PRODUCT CRUD HANDLERS
  // ------------------------------
  const openCreateProductModal = () => {
    const defaultBizId =
      selectedBusinessFilter !== 'all' ? selectedBusinessFilter : allBusinesses[0]?.id || '';
    if (!defaultBizId) {
      notify('Cadastre uma empresa antes de adicionar produtos.', 'error');
      return;
    }
    const storeCats = allCategories.filter(c => c.business_id === defaultBizId);
    setEditingProduct(null);
    setProdForm({
      business_id: defaultBizId,
      category_id:
        selectedCategoryFilter !== 'all' && storeCats.some(c => c.id === selectedCategoryFilter)
          ? selectedCategoryFilter
          : storeCats[0]?.id || '',
      name: '',
      price: '',
      description: '',
      display_order: allProducts.filter(p => p.business_id === defaultBizId).length + 1,
      active: true,
    });
    setProdError(null);
    setProductModalOpen(true);
  };

  const openEditProductModal = (p: Product) => {
    setEditingProduct(p);
    setProdForm({
      business_id: p.business_id,
      category_id: p.category_id || '',
      name: p.name,
      price: String(p.price),
      description: p.description || '',
      display_order: p.display_order,
      active: p.active,
    });
    setProdError(null);
    setProductModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodForm.business_id) {
      setProdError('Selecione a empresa.');
      return;
    }
    if (!prodForm.name.trim()) {
      setProdError('Informe o nome do produto.');
      return;
    }
    const priceNum = parseFloat(prodForm.price.replace(',', '.'));
    if (isNaN(priceNum) || priceNum < 0) {
      setProdError('Informe um preço válido.');
      return;
    }

    setSavingProd(true);
    setProdError(null);
    try {
      const saved = await supabaseService.saveProduct({
        id: editingProduct?.id,
        business_id: prodForm.business_id,
        category_id: prodForm.category_id || null,
        name: prodForm.name.trim(),
        price: priceNum,
        description: prodForm.description.trim() || null,
        display_order: Number(prodForm.display_order) || 1,
        active: prodForm.active,
      });
      setAllProducts(prev =>
        editingProduct ? prev.map(p => (p.id === saved.id ? saved : p)) : [...prev, saved]
      );
      setProductModalOpen(false);
      notify(editingProduct ? 'Produto atualizado.' : 'Produto cadastrado.');
    } finally {
      setSavingProd(false);
    }
  };

  const handleToggleProduct = async (prod: Product) => {
    await supabaseService.toggleProductActive(prod.id, !prod.active);
    setAllProducts(prev => prev.map(p => (p.id === prod.id ? { ...p, active: !p.active } : p)));
    notify(`"${prod.name}" ${!prod.active ? 'ativado' : 'pausado'}.`);
  };

  // ------------------------------
  // ATTENDANT CRUD HANDLERS
  // ------------------------------
  const openCreateAttendantModal = () => {
    const defaultBizId =
      selectedBusinessFilter !== 'all' ? selectedBusinessFilter : allBusinesses[0]?.id || '';
    if (!defaultBizId) {
      notify('Cadastre uma empresa antes de adicionar operadores.', 'error');
      return;
    }
    setEditingAttendant(null);
    setAttForm({
      business_id: defaultBizId,
      name: '',
      email: '',
      password: '',
      code: String(Math.floor(10 + Math.random() * 90)),
      role: 'atendente',
      active: true,
    });
    setShowAttPass(false);
    setAttError(null);
    setAttendantModalOpen(true);
  };

  const openEditAttendantModal = (att: Attendant) => {
    setEditingAttendant(att);
    setAttForm({
      business_id: att.business_id,
      name: att.name,
      email: att.email || '',
      password: '',
      code: att.code || '01',
      role: att.role === 'caixa' ? 'caixa' : 'atendente',
      active: att.active,
    });
    setShowAttPass(false);
    setAttError(null);
    setAttendantModalOpen(true);
  };

  const handleSaveAttendant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attForm.business_id || !attForm.name.trim() || !attForm.email.trim()) {
      setAttError('Preencha empresa, nome e e-mail do operador.');
      return;
    }
    const cleanPass = attForm.password.trim();
    if (!editingAttendant && cleanPass.length < 4) {
      setAttError('Informe uma senha com pelo menos 4 caracteres.');
      return;
    }
    if (editingAttendant && cleanPass && cleanPass.length < 4) {
      setAttError('A nova senha deve ter pelo menos 4 caracteres.');
      return;
    }

    setSavingAtt(true);
    setAttError(null);
    try {
      const saved = await supabaseService.saveAttendant({
        id: editingAttendant?.id,
        business_id: attForm.business_id,
        name: attForm.name.trim(),
        email: attForm.email.trim().toLowerCase(),
        password: cleanPass || editingAttendant?.password || '',
        code: attForm.code.trim() || '01',
        role: attForm.role,
        active: attForm.active,
      });
      if (saved) {
        setAllAttendants(prev =>
          editingAttendant ? prev.map(a => (a.id === saved.id ? saved : a)) : [...prev, saved]
        );
      }
      setAttendantModalOpen(false);
      notify(editingAttendant ? 'Operador atualizado.' : 'Operador cadastrado.');
    } finally {
      setSavingAtt(false);
    }
  };

  const handleToggleAttendantActive = async (att: Attendant) => {
    const saved = await supabaseService.saveAttendant({
      ...att,
      active: !att.active,
    });
    if (saved) {
      setAllAttendants(prev => prev.map(a => (a.id === saved.id ? saved : a)));
      notify(`Operador "${att.name}" ${saved.active ? 'ativado' : 'desativado'}.`);
    }
  };

  // ------------------------------
  // CONFIRMATION EXECUTOR
  // ------------------------------
  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    setProcessingConfirm(true);
    try {
      switch (confirmAction.type) {
        case 'delete_business': {
          const res = await supabaseService.deleteBusiness(confirmAction.id);
          if (!res.success) {
            notify('Erro ao excluir empresa no banco de dados.', 'error');
            break;
          }
          setAllBusinesses(prev => {
            const next = prev.filter(b => b.id !== confirmAction.id);
            onBusinessesChange(next);
            return next;
          });
          setAllProducts(prev => prev.filter(p => p.business_id !== confirmAction.id));
          setAllCategories(prev => prev.filter(c => c.business_id !== confirmAction.id));
          setAllAttendants(prev => prev.filter(a => a.business_id !== confirmAction.id));
          setAllOrders(prev => prev.filter(o => o.business_id !== confirmAction.id));
          if (selectedBusinessFilter === confirmAction.id) {
            setSelectedBusinessFilter('all');
          }
          notify('Empresa e todos os seus dados foram excluídos.');
          break;
        }
        case 'delete_category': {
          await supabaseService.deleteCategory(confirmAction.id);
          setAllCategories(prev => prev.filter(c => c.id !== confirmAction.id));
          setAllProducts(prev =>
            prev.map(p => (p.category_id === confirmAction.id ? { ...p, category_id: null } : p))
          );
          if (selectedCategoryFilter === confirmAction.id) {
            setSelectedCategoryFilter('all');
          }
          notify('Categoria excluída.');
          break;
        }
        case 'delete_product': {
          await supabaseService.deleteProduct(confirmAction.id);
          setAllProducts(prev => prev.filter(p => p.id !== confirmAction.id));
          notify('Produto excluído.');
          break;
        }
        case 'delete_attendant': {
          await supabaseService.deleteAttendant(confirmAction.id);
          setAllAttendants(prev => prev.filter(a => a.id !== confirmAction.id));
          notify('Operador excluído.');
          break;
        }
        case 'cancel_order': {
          await supabaseService.cancelOrderPayment(confirmAction.id);
          setAllOrders(prev =>
            prev.map(o =>
              o.id === confirmAction.id
                ? { ...o, order_status: 'cancelado', payment_status: 'cancelled' }
                : o
            )
          );
          notify('Pedido marcado como estornado/cancelado.');
          break;
        }
        case 'delete_order': {
          const ok = await supabaseService.deleteOrder(confirmAction.id);
          if (ok) {
            setAllOrders(prev => prev.filter(o => o.id !== confirmAction.id));
            notify('Pedido removido definitivamente.');
          } else {
            notify('Não foi possível excluir o pedido.', 'error');
          }
          break;
        }
      }
      setConfirmAction(null);
    } finally {
      setProcessingConfirm(false);
    }
  };

  // ------------------------------
  // EXPORT & PRINT REPORTS
  // ------------------------------
  const handleExportSettlementCsv = () => {
    const header = [
      'Empresa',
      'Vendas',
      'Bruto (R$)',
      'Stone Cartao/PIX (R$)',
      'Dinheiro (R$)',
      `Imposto ${taxPercent}% (R$)`,
      `Comissao ${commissionPercent}% (R$)`,
      'Liquido a Repassar (R$)',
    ].join(';');

    const lines = settlementRows.map(r =>
      [
        `"${r.business.name.replace(/"/g, '""')}"`,
        r.ordersCount,
        r.gross.toFixed(2).replace('.', ','),
        r.stone.toFixed(2).replace('.', ','),
        r.cash.toFixed(2).replace('.', ','),
        r.tax.toFixed(2).replace('.', ','),
        r.commission.toFixed(2).replace('.', ','),
        r.netPayout.toFixed(2).replace('.', ','),
      ].join(';')
    );

    const csv = '\uFEFF' + [header, ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `relatorio_geral_printfood_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    notify('Relatório CSV exportado.');
  };

  const handleExportOrdersCsv = () => {
    const header = ['Ficha', 'Data', 'Empresa', 'Operador', 'Pagamento', 'ATK Stone', 'Status', 'Total (R$)'].join(';');
    const lines = filteredOrders.map(o =>
      [
        o.ticket_number,
        new Date(o.created_at || Date.now()).toLocaleString('pt-BR'),
        `"${(businessMap.get(o.business_id)?.name || o.business_id).replace(/"/g, '""')}"`,
        `"${(o.attendant_name || 'Caixa Central').replace(/"/g, '""')}"`,
        o.payment_method,
        o.stone_atk || '',
        o.order_status === 'cancelado' ? 'CANCELADO' : o.payment_status.toUpperCase(),
        o.total.toFixed(2).replace('.', ','),
      ].join(';')
    );
    const csv = '\uFEFF' + [header, ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pedidos_printfood_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    notify('Histórico de pedidos CSV exportado.');
  };

  const handlePrintSettlement = () => {
    const cfg = supabaseService.getPrinterConfig();
    const activeRows = settlementRows
      .filter(r => r.ordersCount > 0)
      .map(r => ({
        businessName: r.business.name,
        ordersCount: r.ordersCount,
        gross: r.gross,
        stone: r.stone,
        cash: r.cash,
        tax: r.tax,
        commission: r.commission,
        netPayout: r.netPayout,
      }));

    if (cfg.targetMode === 'stone_smartpos' && cfg.stonePrintTarget !== 'pc_spooler') {
      printMasterSettlementOnStone(
        {
          periodLabel: getPeriodLabel(),
          taxPercent,
          commissionPercent,
          feeBaseLabel: feeBase === 'gross' ? 'Sobre Bruto' : 'Sobre Stone',
          totalGross: totals.gross,
          totalStone: totals.stone,
          totalCash: totals.cash,
          totalTax: totals.tax,
          totalCommission: totals.commission,
          totalNetPayout: totals.netPayout,
          rows: activeRows,
        },
        cfg
      );
      notify('Relatório enviado para a bobina 58mm da Stone.');
      return;
    }
    window.print();
    notify('Janela de impressão aberta.');
  };

  const navItems: { id: MasterSection; label: string; count?: number; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Relatórios', icon: <BarChart3 className="w-4 h-4 shrink-0" /> },
    { id: 'businesses', label: 'Empresas', count: allBusinesses.length, icon: <Store className="w-4 h-4 shrink-0" /> },
    { id: 'products', label: 'Cardápios', count: allProducts.length, icon: <UtensilsCrossed className="w-4 h-4 shrink-0" /> },
    { id: 'attendants', label: 'Equipe', count: allAttendants.length, icon: <Users className="w-4 h-4 shrink-0" /> },
    { id: 'orders', label: 'Pedidos', count: allOrders.length, icon: <ReceiptText className="w-4 h-4 shrink-0" /> },
  ];

  const sectionMeta: Record<MasterSection, { title: string; subtitle: string }> = {
    overview: {
      title: 'Relatórios Consolidados & Repasses',
      subtitle: 'Faturamento global, meios de pagamento, imposto e comissão por empresa.',
    },
    businesses: {
      title: 'Gestão de Empresas',
      subtitle: 'Adicione, edite credenciais, exclua ou abra o PDV de qualquer restaurante.',
    },
    products: {
      title: 'Cardápios, Categorias & Produtos',
      subtitle: 'Gerencie categorias e itens de venda de todas as empresas cadastradas.',
    },
    attendants: {
      title: 'Equipe & Acessos por Empresa',
      subtitle: 'Cadastre, edite senhas, altere permissões ou remova operadores.',
    },
    orders: {
      title: 'Pedidos & Auditoria Geral',
      subtitle: 'Consulte, estorne ou exclua pedidos de qualquer empresa e período.',
    },
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col lg:flex-row font-['Plus_Jakarta_Sans',sans-serif]">
      {/* SIDEBAR DESKTOP */}
      <aside className="lg:w-64 bg-neutral-900 border-b lg:border-b-0 lg:border-r border-neutral-800 flex flex-col shrink-0">
        <div className="px-5 py-4 border-b border-neutral-800 flex items-center justify-between gap-3">
          <PrintFoodLogo size="sm" />
          <button
            type="button"
            onClick={onLogout}
            className="lg:hidden px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-red-950/60 text-neutral-300 hover:text-red-300 text-xs font-bold inline-flex items-center gap-1.5 transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sair</span>
          </button>
        </div>

        <nav className="p-3 flex lg:flex-col gap-1.5 overflow-x-auto no-scrollbar">
          {navItems.map(item => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-orange-600 text-white shadow-sm'
                    : 'text-neutral-400 hover:text-white hover:bg-neutral-800/80'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                {typeof item.count === 'number' && (
                  <span
                    className={`font-mono tabular-nums text-[11px] ${
                      active ? 'text-orange-100' : 'text-neutral-500'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="hidden lg:flex mt-auto p-4 border-t border-neutral-800 flex-col gap-3">
          <div className="min-w-0">
            <div className="text-xs font-bold text-white truncate">{currentUser.name}</div>
            <div className="text-[11px] text-neutral-400 font-mono truncate">{currentUser.email}</div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full py-2 px-3 rounded-xl bg-neutral-800 hover:bg-red-950/60 border border-neutral-700 hover:border-red-800/60 text-neutral-200 hover:text-red-200 text-xs font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sair da Conta</span>
          </button>
        </div>
      </aside>

      {/* MAIN WORKSPACE */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* TOP HEADER */}
        <header className="px-4 sm:px-8 py-4 bg-neutral-900/60 border-b border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-black text-white truncate">
              {sectionMeta[section].title}
            </h1>
            <p className="text-xs text-neutral-400 mt-0.5 truncate">
              {sectionMeta[section].subtitle}
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => loadMasterData(true)}
              disabled={refreshing}
              className="py-2 px-3.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
            </button>

            {section === 'products' ? (
              <button
                type="button"
                onClick={openCreateProductModal}
                className="py-2 px-4 bg-orange-600 hover:bg-orange-500 text-white rounded-xl text-xs font-black inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Novo Produto</span>
              </button>
            ) : section === 'attendants' ? (
              <button
                type="button"
                onClick={openCreateAttendantModal}
                className="py-2 px-4 bg-orange-600 hover:bg-orange-500 text-white rounded-xl text-xs font-black inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Novo Operador</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={openCreateBusinessModal}
                className="py-2 px-4 bg-orange-600 hover:bg-orange-500 text-white rounded-xl text-xs font-black inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Nova Empresa</span>
              </button>
            )}
          </div>
        </header>

        {/* BODY */}
        <main className="flex-1 p-4 sm:p-8 overflow-y-auto space-y-6 max-w-7xl w-full mx-auto">
          {feedback && (
            <div
              className={`px-4 py-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-3 ${
                feedback.type === 'error'
                  ? 'bg-red-950/60 border-red-800 text-red-200'
                  : 'bg-emerald-950/60 border-emerald-800 text-emerald-200'
              }`}
            >
              <div className="flex items-center gap-2">
                {feedback.type === 'error' ? (
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                ) : (
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                )}
                <span>{feedback.text}</span>
              </div>
              <button type="button" onClick={() => setFeedback(null)} className="p-1 hover:bg-white/10 rounded-lg">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3 text-neutral-400">
              <Loader2 className="w-7 h-7 animate-spin text-orange-500" />
              <span className="text-xs font-bold">Carregando dados de todas as empresas...</span>
            </div>
          ) : (
            <>
              {/* ================================================= */}
              {/* SECTION 1: OVERVIEW & REPORTS                     */}
              {/* ================================================= */}
              {section === 'overview' && (
                <div className="space-y-6">
                  {/* FILTER BAR */}
                  <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 space-y-3">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            ['dia', 'Hoje'],
                            ['turno_manha', 'Manhã'],
                            ['turno_tarde', 'Tarde'],
                            ['turno_noite', 'Noite'],
                            ['semana', '7 dias'],
                            ['mes', 'Mês'],
                            ['tudo', 'Tudo'],
                          ] as [MasterPeriod, string][]
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setPeriod(key)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                              period === key
                                ? 'bg-orange-600 text-white'
                                : 'bg-neutral-950 text-neutral-400 hover:text-white border border-neutral-800'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-2">
                        <select
                          value={selectedBusinessFilter}
                          onChange={e => setSelectedBusinessFilter(e.target.value)}
                          className="bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-orange-500"
                        >
                          <option value="all">Todas as Empresas ({allBusinesses.length})</option>
                          {allBusinesses.map(b => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-neutral-800">
                      <label className="flex items-center justify-between gap-3 bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2">
                        <span className="text-xs font-bold text-neutral-300 whitespace-nowrap">Imposto (%)</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          value={taxPercent}
                          onChange={e => setTaxPercent(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                          className="w-20 bg-neutral-900 border border-neutral-800 rounded-lg px-2 py-1 text-xs font-mono font-bold text-white text-right outline-none focus:border-orange-500"
                        />
                      </label>

                      <label className="flex items-center justify-between gap-3 bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2">
                        <span className="text-xs font-bold text-neutral-300 whitespace-nowrap">Comissão (%)</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          value={commissionPercent}
                          onChange={e => setCommissionPercent(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                          className="w-20 bg-neutral-900 border border-neutral-800 rounded-lg px-2 py-1 text-xs font-mono font-bold text-white text-right outline-none focus:border-orange-500"
                        />
                      </label>

                      <label className="flex items-center justify-between gap-3 bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2">
                        <span className="text-xs font-bold text-neutral-300 whitespace-nowrap">Descontar sobre</span>
                        <select
                          value={feeBase}
                          onChange={e => setFeeBase(e.target.value as 'stone' | 'gross')}
                          className="bg-neutral-900 border border-neutral-800 rounded-lg px-2.5 py-1 text-xs font-bold text-white outline-none"
                        >
                          <option value="stone">Conta Stone</option>
                          <option value="gross">Total Bruto</option>
                        </select>
                      </label>
                    </div>
                  </div>

                  {/* 4-COLUMN KPI STRIP */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5">
                      <div className="text-xs font-semibold text-neutral-400">Faturamento Bruto</div>
                      <div className="text-2xl font-black font-mono tabular-nums text-white mt-1.5">
                        {formatMoney(totals.gross)}
                      </div>
                      <div className="text-xs text-neutral-400 mt-1 tabular-nums">
                        {totals.ordersCount} {totals.ordersCount === 1 ? 'venda aprovada' : 'vendas aprovadas'} · {getPeriodLabel()}
                      </div>
                    </div>

                    <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5">
                      <div className="text-xs font-semibold text-neutral-400">Conta Stone vs Dinheiro</div>
                      <div className="text-2xl font-black font-mono tabular-nums text-sky-400 mt-1.5">
                        {formatMoney(totals.stone)}
                      </div>
                      <div className="text-xs text-neutral-400 mt-1 tabular-nums">
                        Em espécie nas lojas: {formatMoney(totals.cash)}
                      </div>
                    </div>

                    <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5">
                      <div className="text-xs font-semibold text-neutral-400">Deduções (Imposto + Comissão)</div>
                      <div className="text-2xl font-black font-mono tabular-nums text-amber-400 mt-1.5">
                        -{formatMoney(totals.tax + totals.commission)}
                      </div>
                      <div className="text-xs text-neutral-400 mt-1 tabular-nums">
                        Imposto {formatMoney(totals.tax)} · Comissão {formatMoney(totals.commission)}
                      </div>
                    </div>

                    <div className="bg-neutral-900 border border-emerald-800/60 rounded-2xl p-5">
                      <div className="text-xs font-semibold text-emerald-300">Líquido a Repassar</div>
                      <div className="text-2xl font-black font-mono tabular-nums text-emerald-400 mt-1.5">
                        {formatMoney(totals.netPayout)}
                      </div>
                      <div className="text-xs text-neutral-400 mt-1">
                        Stone − Imposto ({taxPercent}%) − Comissão ({commissionPercent}%)
                      </div>
                    </div>
                  </div>

                  {/* PAYMENT METHODS SUMMARY */}
                  <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                      <div>
                        <h2 className="text-sm font-black text-white">Recebimentos por Forma de Pagamento</h2>
                        <p className="text-xs text-neutral-400">Distribuição no período selecionado</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleExportSettlementCsv}
                          className="py-2 px-3.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Exportar CSV</span>
                        </button>
                        <button
                          type="button"
                          onClick={handlePrintSettlement}
                          className="py-2 px-3.5 bg-orange-600 hover:bg-orange-500 text-white rounded-xl text-xs font-black inline-flex items-center gap-1.5 transition cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Imprimir Relatório</span>
                        </button>
                      </div>
                    </div>

                    {Object.keys(paymentBreakdown).length === 0 ? (
                      <div className="py-6 text-center text-xs text-neutral-500">
                        Nenhuma venda aprovada encontrada neste período.
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                        {Object.entries(paymentBreakdown).map(([method, info]) => (
                          <div key={method} className="bg-neutral-950 border border-neutral-800 rounded-xl p-3.5">
                            <div className="text-xs font-bold text-neutral-400 uppercase">{method}</div>
                            <div className="text-base font-black font-mono tabular-nums text-white mt-1">
                              {formatMoney(info.total)}
                            </div>
                            <div className="text-[11px] text-neutral-500 tabular-nums mt-0.5">
                              {info.count} {info.count === 1 ? 'venda' : 'vendas'}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* SETTLEMENT TABLE BY BUSINESS */}
                  <div className="bg-neutral-900 border border-neutral-800 rounded-2xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-neutral-800 flex items-center justify-between">
                      <h2 className="text-sm font-black text-white">Desempenho e Repasse por Empresa</h2>
                      <span className="text-xs text-neutral-400 tabular-nums">{settlementRows.length} empresas</span>
                    </div>

                    {settlementRows.length === 0 ? (
                      <div className="py-12 text-center space-y-3">
                        <p className="text-xs text-neutral-400">Nenhuma empresa cadastrada ainda.</p>
                        <button
                          type="button"
                          onClick={openCreateBusinessModal}
                          className="py-2 px-4 bg-orange-600 hover:bg-orange-500 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Cadastrar Primeira Empresa</span>
                        </button>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs sm:text-sm">
                          <thead className="bg-neutral-950 text-neutral-400 text-[11px] font-bold uppercase border-b border-neutral-800">
                            <tr>
                              <th className="py-3 px-4">Empresa</th>
                              <th className="py-3 px-3 text-right">Vendas</th>
                              <th className="py-3 px-3 text-right">Bruto</th>
                              <th className="py-3 px-3 text-right">Stone</th>
                              <th className="py-3 px-3 text-right">Dinheiro</th>
                              <th className="py-3 px-3 text-right">Imposto</th>
                              <th className="py-3 px-3 text-right">Comissão</th>
                              <th className="py-3 px-4 text-right">A Repassar</th>
                              <th className="py-3 px-4 text-right">Ações</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-800/70">
                            {settlementRows.map(row => (
                              <tr key={row.business.id} className="hover:bg-neutral-800/30 transition">
                                <td className="py-3 px-4">
                                  <div className="font-bold text-white">{row.business.name}</div>
                                  <div className="text-[11px] text-neutral-400">
                                    {row.business.owner_email || 'Sem e-mail'}
                                    {row.business.stone_code ? ` · Stone ${row.business.stone_code}` : ''}
                                  </div>
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums text-neutral-200">
                                  {row.ordersCount}
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-white">
                                  {formatMoney(row.gross)}
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums text-sky-400">
                                  {formatMoney(row.stone)}
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums text-neutral-400">
                                  {formatMoney(row.cash)}
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums text-rose-400">
                                  -{formatMoney(row.tax)}
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums text-amber-400">
                                  -{formatMoney(row.commission)}
                                </td>
                                <td className="py-3 px-4 text-right font-mono tabular-nums font-black text-emerald-400">
                                  {formatMoney(row.netPayout)}
                                </td>
                                <td className="py-3 px-4 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => openEditBusinessModal(row.business)}
                                      className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white transition"
                                      title="Editar empresa"
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        supabaseService.setActiveBusinessId(row.business.id);
                                        onSelectBusiness(row.business);
                                      }}
                                      className="px-2.5 py-1.5 rounded-lg bg-orange-600/20 hover:bg-orange-600 text-orange-300 hover:text-white text-xs font-bold inline-flex items-center gap-1 transition"
                                    >
                                      <span>PDV</span>
                                      <ArrowRight className="w-3 h-3" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ================================================= */}
              {/* SECTION 2: BUSINESSES CRUD                        */}
              {/* ================================================= */}
              {section === 'businesses' && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="relative flex-1 max-w-md">
                      <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={businessSearch}
                        onChange={e => setBusinessSearch(e.target.value)}
                        placeholder="Buscar por nome, e-mail, CNPJ ou StoneCode..."
                        className="w-full bg-neutral-900 border border-neutral-800 focus:border-orange-500 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white outline-none"
                      />
                    </div>
                    <div className="text-xs text-neutral-400 tabular-nums">
                      Exibindo {filteredBusinesses.length} de {allBusinesses.length} empresas
                    </div>
                  </div>

                  <div className="bg-neutral-900 border border-neutral-800 rounded-2xl overflow-hidden">
                    {filteredBusinesses.length === 0 ? (
                      <div className="py-12 text-center space-y-3">
                        <p className="text-xs text-neutral-400">
                          {allBusinesses.length === 0
                            ? 'Nenhuma empresa cadastrada ainda.'
                            : `Nenhuma empresa encontrada para "${businessSearch}".`}
                        </p>
                        <button
                          type="button"
                          onClick={openCreateBusinessModal}
                          className="py-2 px-4 bg-orange-600 hover:bg-orange-500 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Nova Empresa</span>
                        </button>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs sm:text-sm">
                          <thead className="bg-neutral-950 text-neutral-400 text-[11px] font-bold uppercase border-b border-neutral-800">
                            <tr>
                              <th className="py-3 px-4">Empresa</th>
                              <th className="py-3 px-3">Acesso Gestor</th>
                              <th className="py-3 px-3">Documentos / Stone</th>
                              <th className="py-3 px-3 text-right">Produtos</th>
                              <th className="py-3 px-3 text-right">Equipe</th>
                              <th className="py-3 px-3 text-right">Faturamento</th>
                              <th className="py-3 px-4 text-right">Ações</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-800/70">
                            {filteredBusinesses.map(b => {
                              const st = statsByBusiness.get(b.id) || { products: 0, attendants: 0, orders: 0, revenue: 0 };
                              const hasLogin = Boolean(b.owner_email && b.access_password);
                              return (
                                <tr key={b.id} className="hover:bg-neutral-800/30 transition">
                                  <td className="py-3.5 px-4">
                                    <div className="font-bold text-white">{b.name}</div>
                                    <div className="text-[11px] text-neutral-400 mt-0.5">
                                      {b.phone ? `PIX/Tel: ${b.phone}` : 'Sem telefone'}
                                    </div>
                                  </td>
                                  <td className="py-3.5 px-3">
                                    <div className="text-xs font-mono text-neutral-200">{b.owner_email || '—'}</div>
                                    <div className={`text-[11px] mt-0.5 ${hasLogin ? 'text-emerald-400' : 'text-amber-400'}`}>
                                      {hasLogin ? 'Senha ativa' : 'Sem senha de login'}
                                    </div>
                                  </td>
                                  <td className="py-3.5 px-3 text-xs text-neutral-300">
                                    <div>{b.document || 'CNPJ não informado'}</div>
                                    <div className="text-[11px] font-mono text-neutral-400 mt-0.5">
                                      {b.stone_code ? `StoneCode: ${b.stone_code}` : 'Sem StoneCode'}
                                    </div>
                                  </td>
                                  <td className="py-3.5 px-3 text-right font-mono tabular-nums text-neutral-200">
                                    {st.products}
                                  </td>
                                  <td className="py-3.5 px-3 text-right font-mono tabular-nums text-neutral-200">
                                    {st.attendants}
                                  </td>
                                  <td className="py-3.5 px-3 text-right">
                                    <div className="font-mono tabular-nums font-bold text-white">{formatMoney(st.revenue)}</div>
                                    <div className="text-[11px] text-neutral-500 tabular-nums">{st.orders} vendas</div>
                                  </td>
                                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          supabaseService.setActiveBusinessId(b.id);
                                          onSelectBusiness(b);
                                        }}
                                        className="px-2.5 py-1.5 rounded-lg bg-orange-600/20 hover:bg-orange-600 text-orange-300 hover:text-white text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer"
                                        title="Abrir PDV desta empresa"
                                      >
                                        <span>Abrir PDV</span>
                                        <ArrowRight className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => openEditBusinessModal(b)}
                                        className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white transition cursor-pointer"
                                        title="Editar empresa"
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setConfirmAction({
                                            type: 'delete_business',
                                            id: b.id,
                                            title: `Excluir "${b.name}"?`,
                                            description:
                                              'Esta ação removerá permanentemente a empresa, seu cardápio, operadores e histórico de pedidos.',
                                            confirmLabel: 'Sim, Excluir Empresa',
                                          })
                                        }
                                        className="p-1.5 rounded-lg bg-neutral-800 hover:bg-red-950 text-neutral-400 hover:text-red-400 transition cursor-pointer"
                                        title="Excluir empresa"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ================================================= */}
              {/* SECTION 3: CATEGORIES & PRODUCTS CRUD             */}
              {/* ================================================= */}
              {section === 'products' && (
                <div className="space-y-5">
                  {/* FILTER BAR */}
                  <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 flex flex-wrap items-center gap-3">
                    <select
                      value={selectedBusinessFilter}
                      onChange={e => {
                        setSelectedBusinessFilter(e.target.value);
                        setSelectedCategoryFilter('all');
                      }}
                      className="bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-orange-500"
                    >
                      <option value="all">Todas as Empresas</option>
                      {allBusinesses.map(b => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>

                    <select
                      value={selectedCategoryFilter}
                      onChange={e => setSelectedCategoryFilter(e.target.value)}
                      className="bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-orange-500"
                    >
                      <option value="all">Todas as Categorias ({visibleCategories.length})</option>
                      {visibleCategories.map(c => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                          {selectedBusinessFilter === 'all' ? ` (${businessMap.get(c.business_id)?.name || ''})` : ''}
                        </option>
                      ))}
                    </select>

                    <select
                      value={productStatusFilter}
                      onChange={e => setProductStatusFilter(e.target.value as any)}
                      className="bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-orange-500"
                    >
                      <option value="all">Todos os Status</option>
                      <option value="active">Somente Ativos</option>
                      <option value="inactive">Somente Pausados</option>
                    </select>

                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={productSearch}
                        onChange={e => setProductSearch(e.target.value)}
                        placeholder="Buscar produto ou empresa..."
                        className="w-full bg-neutral-950 border border-neutral-800 focus:border-orange-500 rounded-xl pl-9 pr-3 py-2 text-xs text-white outline-none"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={openCreateCategoryModal}
                      className="py-2 px-3 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer"
                    >
                      <FolderPlus className="w-3.5 h-3.5 text-orange-400" />
                      <span>Nova Categoria</span>
                    </button>
                  </div>

                  {/* CATEGORIES LIST */}
                  <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4">
                    <div className="flex items-center justify-between mb-3">
                      <h2 className="text-xs font-black uppercase tracking-wider text-neutral-400">
                        Categorias ({visibleCategories.length})
                      </h2>
                    </div>
                    {visibleCategories.length === 0 ? (
                      <p className="text-xs text-neutral-500">Nenhuma categoria cadastrada neste filtro.</p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {visibleCategories.map(cat => (
                          <div
                            key={cat.id}
                            className="flex items-center gap-2 bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-1.5 text-xs"
                          >
                            <span className="font-bold text-white">{cat.name}</span>
                            {selectedBusinessFilter === 'all' && (
                              <span className="text-neutral-500">· {businessMap.get(cat.business_id)?.name || 'Loja'}</span>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditCategoryModal(cat)}
                              className="p-1 text-neutral-400 hover:text-white transition"
                              title="Editar categoria"
                            >
                              <Edit2 className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmAction({
                                  type: 'delete_category',
                                  id: cat.id,
                                  title: `Excluir categoria "${cat.name}"?`,
                                  description: 'Os produtos desta categoria permanecerão no sistema sem categoria vinculada.',
                                  confirmLabel: 'Excluir Categoria',
                                })
                              }
                              className="p-1 text-neutral-400 hover:text-red-400 transition"
                              title="Excluir categoria"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* PRODUCTS TABLE */}
                  <div className="bg-neutral-900 border border-neutral-800 rounded-2xl overflow-hidden">
                    {filteredProducts.length === 0 ? (
                      <div className="py-12 text-center space-y-3">
                        <p className="text-xs text-neutral-400">Nenhum produto encontrado.</p>
                        <button
                          type="button"
                          onClick={openCreateProductModal}
                          className="py-2 px-4 bg-orange-600 hover:bg-orange-500 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Cadastrar Produto</span>
                        </button>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs sm:text-sm">
                          <thead className="bg-neutral-950 text-neutral-400 text-[11px] font-bold uppercase border-b border-neutral-800">
                            <tr>
                              <th className="py-3 px-4">Produto</th>
                              <th className="py-3 px-3">Empresa</th>
                              <th className="py-3 px-3">Categoria</th>
                              <th className="py-3 px-3 text-right">Preço</th>
                              <th className="py-3 px-3 text-center">Status</th>
                              <th className="py-3 px-4 text-right">Ações</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-800/70">
                            {filteredProducts.map(prod => {
                              const cat = prod.category_id ? categoryMap.get(prod.category_id) : null;
                              const biz = businessMap.get(prod.business_id);
                              return (
                                <tr key={prod.id} className="hover:bg-neutral-800/30 transition">
                                  <td className="py-3 px-4">
                                    <div className="font-bold text-white">{prod.name}</div>
                                    {prod.description && (
                                      <div className="text-[11px] text-neutral-400 truncate max-w-xs">{prod.description}</div>
                                    )}
                                  </td>
                                  <td className="py-3 px-3 text-xs text-neutral-300">{biz?.name || '—'}</td>
                                  <td className="py-3 px-3 text-xs text-neutral-400">{cat?.name || 'Sem categoria'}</td>
                                  <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-white">
                                    {formatMoney(prod.price)}
                                  </td>
                                  <td className="py-3 px-3 text-center">
                                    <button
                                      type="button"
                                      onClick={() => handleToggleProduct(prod)}
                                      className={`text-xs font-bold transition cursor-pointer ${
                                        prod.active ? 'text-emerald-400 hover:text-emerald-300' : 'text-neutral-500 hover:text-neutral-300'
                                      }`}
                                    >
                                      {prod.active ? 'Ativo' : 'Pausado'}
                                    </button>
                                  </td>
                                  <td className="py-3 px-4 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => openEditProductModal(prod)}
                                        className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white transition cursor-pointer"
                                        title="Editar produto"
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setConfirmAction({
                                            type: 'delete_product',
                                            id: prod.id,
                                            title: `Excluir produto "${prod.name}"?`,
                                            description: 'O item será removido do cardápio imediatamente.',
                                            confirmLabel: 'Excluir Produto',
                                          })
                                        }
                                        className="p-1.5 rounded-lg bg-neutral-800 hover:bg-red-950 text-neutral-400 hover:text-red-400 transition cursor-pointer"
                                        title="Excluir produto"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ================================================= */}
              {/* SECTION 4: ATTENDANTS / USERS CRUD                */}
              {/* ================================================= */}
              {section === 'attendants' && (
                <div className="space-y-4">
                  <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 flex flex-wrap items-center gap-3">
                    <select
                      value={selectedBusinessFilter}
                      onChange={e => setSelectedBusinessFilter(e.target.value)}
                      className="bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-orange-500"
                    >
                      <option value="all">Todas as Empresas</option>
                      {allBusinesses.map(b => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>

                    <select
                      value={attendantRoleFilter}
                      onChange={e => setAttendantRoleFilter(e.target.value as any)}
                      className="bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-orange-500"
                    >
                      <option value="all">Todos os Níveis</option>
                      <option value="caixa">Caixa / Gestor</option>
                      <option value="atendente">Atendente</option>
                    </select>

                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={attendantSearch}
                        onChange={e => setAttendantSearch(e.target.value)}
                        placeholder="Buscar por nome, e-mail, código ou empresa..."
                        className="w-full bg-neutral-950 border border-neutral-800 focus:border-orange-500 rounded-xl pl-9 pr-3 py-2 text-xs text-white outline-none"
                      />
                    </div>
                  </div>

                  <div className="bg-neutral-900 border border-neutral-800 rounded-2xl overflow-hidden">
                    {filteredAttendants.length === 0 ? (
                      <div className="py-12 text-center space-y-3">
                        <p className="text-xs text-neutral-400">Nenhum operador encontrado neste filtro.</p>
                        <button
                          type="button"
                          onClick={openCreateAttendantModal}
                          className="py-2 px-4 bg-orange-600 hover:bg-orange-500 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Novo Operador</span>
                        </button>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs sm:text-sm">
                          <thead className="bg-neutral-950 text-neutral-400 text-[11px] font-bold uppercase border-b border-neutral-800">
                            <tr>
                              <th className="py-3 px-4">Operador</th>
                              <th className="py-3 px-3">Empresa</th>
                              <th className="py-3 px-3">E-mail de Login</th>
                              <th className="py-3 px-3">Nível</th>
                              <th className="py-3 px-3 text-center">Status</th>
                              <th className="py-3 px-4 text-right">Ações</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-800/70">
                            {filteredAttendants.map(att => {
                              const biz = businessMap.get(att.business_id);
                              return (
                                <tr key={att.id} className="hover:bg-neutral-800/30 transition">
                                  <td className="py-3 px-4">
                                    <div className="font-bold text-white">{att.name}</div>
                                    <div className="text-[11px] font-mono text-neutral-400">Cód #{att.code || '01'}</div>
                                  </td>
                                  <td className="py-3 px-3 text-xs text-neutral-300">{biz?.name || '—'}</td>
                                  <td className="py-3 px-3 text-xs font-mono text-neutral-200">{att.email || '—'}</td>
                                  <td className="py-3 px-3 text-xs font-semibold">
                                    <span className={att.role === 'caixa' ? 'text-amber-400' : 'text-sky-400'}>
                                      {att.role === 'caixa' ? 'Caixa / Gestor' : 'Atendente (PDV)'}
                                    </span>
                                  </td>
                                  <td className="py-3 px-3 text-center">
                                    <button
                                      type="button"
                                      onClick={() => handleToggleAttendantActive(att)}
                                      className={`inline-flex items-center gap-1 text-xs font-bold cursor-pointer ${
                                        att.active ? 'text-emerald-400' : 'text-neutral-500'
                                      }`}
                                      title="Alternar ativo/inativo"
                                    >
                                      <Power className="w-3 h-3" />
                                      <span>{att.active ? 'Ativo' : 'Inativo'}</span>
                                    </button>
                                  </td>
                                  <td className="py-3 px-4 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => openEditAttendantModal(att)}
                                        className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white transition cursor-pointer"
                                        title="Editar operador"
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setConfirmAction({
                                            type: 'delete_attendant',
                                            id: att.id,
                                            title: `Excluir "${att.name}"?`,
                                            description: 'Este operador perderá o acesso imediatamente.',
                                            confirmLabel: 'Excluir Operador',
                                          })
                                        }
                                        className="p-1.5 rounded-lg bg-neutral-800 hover:bg-red-950 text-neutral-400 hover:text-red-400 transition cursor-pointer"
                                        title="Excluir operador"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ================================================= */}
              {/* SECTION 5: ORDERS & AUDIT                         */}
              {/* ================================================= */}
              {section === 'orders' && (
                <div className="space-y-4">
                  <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {(
                        [
                          ['dia', 'Hoje'],
                          ['turno_manha', 'Manhã'],
                          ['turno_tarde', 'Tarde'],
                          ['turno_noite', 'Noite'],
                          ['semana', '7 dias'],
                          ['mes', 'Mês'],
                          ['tudo', 'Tudo'],
                        ] as [MasterPeriod, string][]
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setPeriod(key)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                            period === key
                              ? 'bg-orange-600 text-white'
                              : 'bg-neutral-950 text-neutral-400 hover:text-white border border-neutral-800'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <select
                        value={selectedBusinessFilter}
                        onChange={e => setSelectedBusinessFilter(e.target.value)}
                        className="bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-orange-500"
                      >
                        <option value="all">Todas as Empresas</option>
                        {allBusinesses.map(b => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>

                      <select
                        value={orderStatusFilter}
                        onChange={e => setOrderStatusFilter(e.target.value as any)}
                        className="bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-orange-500"
                      >
                        <option value="todos">Todos os Status</option>
                        <option value="approved">Aprovados</option>
                        <option value="pending">Pendentes</option>
                        <option value="cancelled">Estornados / Cancelados</option>
                      </select>

                      <div className="relative flex-1 min-w-[200px]">
                        <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={orderSearch}
                          onChange={e => setOrderSearch(e.target.value)}
                          placeholder="Buscar ficha #, cliente, operador, ATK ou empresa..."
                          className="w-full bg-neutral-950 border border-neutral-800 focus:border-orange-500 rounded-xl pl-9 pr-3 py-2 text-xs text-white outline-none"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={handleExportOrdersCsv}
                        className="py-2 px-3.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Exportar Pedidos</span>
                      </button>
                    </div>
                  </div>

                  <div className="bg-neutral-900 border border-neutral-800 rounded-2xl overflow-hidden">
                    {filteredOrders.length === 0 ? (
                      <div className="py-12 text-center text-xs text-neutral-500">
                        Nenhum pedido encontrado para os filtros aplicados.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs sm:text-sm">
                          <thead className="bg-neutral-950 text-neutral-400 text-[11px] font-bold uppercase border-b border-neutral-800">
                            <tr>
                              <th className="py-3 px-4">Ficha</th>
                              <th className="py-3 px-3">Data / Hora</th>
                              <th className="py-3 px-3">Empresa</th>
                              <th className="py-3 px-3">Operador</th>
                              <th className="py-3 px-3">Pagamento</th>
                              <th className="py-3 px-3">Status</th>
                              <th className="py-3 px-3 text-right">Valor</th>
                              <th className="py-3 px-4 text-right">Ações</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-800/70">
                            {filteredOrders.slice(0, 150).map(o => {
                              const isCancelled = o.order_status === 'cancelado' || o.payment_status === 'cancelled';
                              const biz = businessMap.get(o.business_id);
                              return (
                                <tr key={o.id} className={`hover:bg-neutral-800/30 transition ${isCancelled ? 'opacity-60' : ''}`}>
                                  <td className="py-3 px-4 font-mono tabular-nums font-bold text-white">
                                    #{o.ticket_number}
                                  </td>
                                  <td className="py-3 px-3 font-mono tabular-nums text-xs text-neutral-400">
                                    {new Date(o.created_at || Date.now()).toLocaleDateString('pt-BR')}{' '}
                                    {new Date(o.created_at || Date.now()).toLocaleTimeString('pt-BR', {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </td>
                                  <td className="py-3 px-3 text-xs font-semibold text-neutral-200">
                                    {biz?.name || '—'}
                                  </td>
                                  <td className="py-3 px-3 text-xs text-neutral-300">
                                    {o.attendant_name || 'Caixa Central'}
                                  </td>
                                  <td className="py-3 px-3">
                                    <div className="text-xs font-bold uppercase text-neutral-200">{o.payment_method}</div>
                                    {(o.stone_atk || o.stone_brand) && (
                                      <div className="text-[11px] font-mono text-emerald-400">
                                        {o.stone_brand ? `${o.stone_brand} · ` : ''}
                                        {o.stone_atk ? `ATK ${o.stone_atk}` : ''}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-3 px-3 text-xs font-bold">
                                    <span
                                      className={
                                        isCancelled
                                          ? 'text-red-400'
                                          : o.payment_status === 'approved'
                                          ? 'text-emerald-400'
                                          : 'text-amber-400'
                                      }
                                    >
                                      {isCancelled ? 'CANCELADO' : o.payment_status.toUpperCase()}
                                    </span>
                                  </td>
                                  <td
                                    className={`py-3 px-3 text-right font-mono tabular-nums font-bold ${
                                      isCancelled ? 'line-through text-neutral-500' : 'text-white'
                                    }`}
                                  >
                                    {formatMoney(o.total)}
                                  </td>
                                  <td className="py-3 px-4 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1.5">
                                      {!isCancelled && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setConfirmAction({
                                              type: 'cancel_order',
                                              id: o.id,
                                              title: `Cancelar Ficha #${o.ticket_number}?`,
                                              description: `O valor de ${formatMoney(o.total)} será marcado como estornado/cancelado nos relatórios.`,
                                              confirmLabel: 'Confirmar Cancelamento',
                                            })
                                          }
                                          className="p-1.5 rounded-lg bg-neutral-800 hover:bg-amber-950 text-neutral-300 hover:text-amber-300 transition cursor-pointer"
                                          title="Cancelar / Estornar no relatório"
                                        >
                                          <RotateCcw className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setConfirmAction({
                                            type: 'delete_order',
                                            id: o.id,
                                            title: `Excluir Ficha #${o.ticket_number}?`,
                                            description: 'Este registro de pedido será apagado permanentemente.',
                                            confirmLabel: 'Excluir Pedido',
                                          })
                                        }
                                        className="p-1.5 rounded-lg bg-neutral-800 hover:bg-red-950 text-neutral-400 hover:text-red-400 transition cursor-pointer"
                                        title="Excluir pedido definitivamente"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* ================================================= */}
      {/* MODAL: CREATE / EDIT BUSINESS                     */}
      {/* ================================================= */}
      {businessModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg bg-neutral-900 border border-neutral-800 rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-6 py-4 bg-neutral-950 border-b border-neutral-800 flex items-center justify-between">
              <h2 className="text-base font-black text-white">
                {editingBusiness ? `Editar Empresa: ${editingBusiness.name}` : 'Cadastrar Nova Empresa'}
              </h2>
              <button
                type="button"
                onClick={() => setBusinessModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-neutral-800 text-neutral-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBusiness} className="p-6 space-y-4">
              {bizError && (
                <div className="p-3 rounded-xl bg-red-950/60 border border-red-800 text-red-200 text-xs font-bold">
                  {bizError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="text-xs font-bold text-neutral-300 block mb-1">Nome do Restaurante / Barraca *</label>
                  <input
                    type="text"
                    required
                    value={bizForm.name}
                    onChange={e => setBizForm({ ...bizForm, name: e.target.value })}
                    placeholder="Ex: Burger House"
                    className="w-full bg-neutral-950 border border-neutral-800 focus:border-orange-500 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-neutral-300 block mb-1">E-mail de Login do Gestor *</label>
                  <input
                    type="email"
                    required
                    value={bizForm.owner_email}
                    onChange={e => setBizForm({ ...bizForm, owner_email: e.target.value })}
                    placeholder="gestor@restaurante.com"
                    className="w-full bg-neutral-950 border border-neutral-800 focus:border-orange-500 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-neutral-300 block mb-1">
                    {editingBusiness ? 'Nova Senha (deixe vazio p/ manter)' : 'Senha de Acesso *'}
                  </label>
                  <div className="relative">
                    <input
                      type={showBizPass ? 'text' : 'password'}
                      required={!editingBusiness}
                      value={bizForm.access_password}
                      onChange={e => setBizForm({ ...bizForm, access_password: e.target.value })}
                      placeholder={editingBusiness ? 'Manter senha atual' : 'Mínimo 4 caracteres'}
                      className="w-full bg-neutral-950 border border-neutral-800 focus:border-orange-500 rounded-xl pl-3.5 pr-10 py-2.5 text-sm text-white outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowBizPass(!showBizPass)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white p-1"
                      tabIndex={-1}
                    >
                      {showBizPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-neutral-300 block mb-1">Telefone / Chave PIX</label>
                  <input
                    type="text"
                    value={bizForm.phone}
                    onChange={e => setBizForm({ ...bizForm, phone: e.target.value })}
                    placeholder="(11) 99999-9999"
                    className="w-full bg-neutral-950 border border-neutral-800 focus:border-orange-500 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-neutral-300 block mb-1">StoneCode</label>
                  <input
                    type="text"
                    value={bizForm.stone_code}
                    onChange={e => setBizForm({ ...bizForm, stone_code: e.target.value })}
                    placeholder="Ex: 123456789"
                    className="w-full bg-neutral-950 border border-neutral-800 focus:border-orange-500 rounded-xl px-3.5 py-2.5 text-sm text-white font-mono outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="text-xs font-bold text-neutral-300 block mb-1">CNPJ / CPF</label>
                  <input
                    type="text"
                    value={bizForm.document}
                    onChange={e => setBizForm({ ...bizForm, document: e.target.value })}
                    placeholder="00.000.000/0001-00"
                    className="w-full bg-neutral-950 border border-neutral-800 focus:border-orange-500 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBusinessModalOpen(false)}
                  className="py-2.5 px-4 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-xl text-xs font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingBiz}
                  className="py-2.5 px-5 bg-orange-600 hover:bg-orange-500 disabled:bg-neutral-800 text-white rounded-xl text-xs font-black"
                >
                  {savingBiz ? 'Salvando...' : editingBusiness ? 'Salvar Alterações' : 'Cadastrar Empresa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================= */}
      {/* MODAL: CREATE / EDIT CATEGORY                     */}
      {/* ================================================= */}
      {categoryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md bg-neutral-900 border border-neutral-800 rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-6 py-4 bg-neutral-950 border-b border-neutral-800 flex items-center justify-between">
              <h2 className="text-base font-black text-white">
                {editingCategory ? 'Editar Categoria' : 'Nova Categoria'}
              </h2>
              <button
                type="button"
                onClick={() => setCategoryModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-neutral-800 text-neutral-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCategory} className="p-6 space-y-4">
              <div>
                <label className="text-xs font-bold text-neutral-300 block mb-1">Empresa *</label>
                <select
                  required
                  value={catForm.business_id}
                  onChange={e => setCatForm({ ...catForm, business_id: e.target.value })}
                  disabled={Boolean(editingCategory)}
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none disabled:opacity-60"
                >
                  {allBusinesses.map(b => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-neutral-300 block mb-1">Nome da Categoria *</label>
                <input
                  type="text"
                  required
                  value={catForm.name}
                  onChange={e => setCatForm({ ...catForm, name: e.target.value })}
                  placeholder="Ex: Lanches, Bebidas, Sobremesas"
                  className="w-full bg-neutral-950 border border-neutral-800 focus:border-orange-500 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-neutral-300 block mb-1">Ordem de Exibição</label>
                <input
                  type="number"
                  min={1}
                  value={catForm.display_order}
                  onChange={e => setCatForm({ ...catForm, display_order: Number(e.target.value) || 1 })}
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCategoryModalOpen(false)}
                  className="py-2.5 px-4 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-xl text-xs font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingCat}
                  className="py-2.5 px-5 bg-orange-600 hover:bg-orange-500 text-white rounded-xl text-xs font-black"
                >
                  {savingCat ? 'Salvando...' : 'Salvar Categoria'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================= */}
      {/* MODAL: CREATE / EDIT PRODUCT                      */}
      {/* ================================================= */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg bg-neutral-900 border border-neutral-800 rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-6 py-4 bg-neutral-950 border-b border-neutral-800 flex items-center justify-between">
              <h2 className="text-base font-black text-white">
                {editingProduct ? `Editar Produto: ${editingProduct.name}` : 'Novo Produto'}
              </h2>
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-neutral-800 text-neutral-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="p-6 space-y-4">
              {prodError && (
                <div className="p-3 rounded-xl bg-red-950/60 border border-red-800 text-red-200 text-xs font-bold">
                  {prodError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="text-xs font-bold text-neutral-300 block mb-1">Empresa *</label>
                  <select
                    required
                    value={prodForm.business_id}
                    onChange={e => {
                      const nextBizId = e.target.value;
                      const cats = allCategories.filter(c => c.business_id === nextBizId);
                      setProdForm({
                        ...prodForm,
                        business_id: nextBizId,
                        category_id: cats[0]?.id || '',
                      });
                    }}
                    disabled={Boolean(editingProduct)}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none disabled:opacity-60"
                  >
                    {allBusinesses.map(b => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-neutral-300 block mb-1">Categoria</label>
                  <select
                    value={prodForm.category_id}
                    onChange={e => setProdForm({ ...prodForm, category_id: e.target.value })}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                  >
                    <option value="">Sem categoria</option>
                    {allCategories
                      .filter(c => c.business_id === prodForm.business_id)
                      .map(c => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="text-xs font-bold text-neutral-300 block mb-1">Nome do Produto *</label>
                  <input
                    type="text"
                    required
                    value={prodForm.name}
                    onChange={e => setProdForm({ ...prodForm, name: e.target.value })}
                    placeholder="Ex: X-Burger Especial"
                    className="w-full bg-neutral-950 border border-neutral-800 focus:border-orange-500 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-neutral-300 block mb-1">Preço (R$) *</label>
                  <input
                    type="text"
                    required
                    value={prodForm.price}
                    onChange={e => setProdForm({ ...prodForm, price: e.target.value })}
                    placeholder="0,00"
                    className="w-full bg-neutral-950 border border-neutral-800 focus:border-orange-500 rounded-xl px-3.5 py-2.5 text-sm text-white font-mono outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-neutral-300 block mb-1">Ordem</label>
                  <input
                    type="number"
                    min={1}
                    value={prodForm.display_order}
                    onChange={e => setProdForm({ ...prodForm, display_order: Number(e.target.value) || 1 })}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-white font-mono outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="text-xs font-bold text-neutral-300 block mb-1">Descrição (Opcional)</label>
                  <input
                    type="text"
                    value={prodForm.description}
                    onChange={e => setProdForm({ ...prodForm, description: e.target.value })}
                    placeholder="Ex: Pão brioche, 180g carne, queijo cheddar"
                    className="w-full bg-neutral-950 border border-neutral-800 focus:border-orange-500 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={prodForm.active}
                  onChange={e => setProdForm({ ...prodForm, active: e.target.checked })}
                  className="w-4 h-4 accent-orange-500 rounded"
                />
                <span className="text-xs font-bold text-neutral-300">Produto ativo no PDV</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setProductModalOpen(false)}
                  className="py-2.5 px-4 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-xl text-xs font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingProd}
                  className="py-2.5 px-5 bg-orange-600 hover:bg-orange-500 text-white rounded-xl text-xs font-black"
                >
                  {savingProd ? 'Salvando...' : 'Salvar Produto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================= */}
      {/* MODAL: CREATE / EDIT ATTENDANT                    */}
      {/* ================================================= */}
      {attendantModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg bg-neutral-900 border border-neutral-800 rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-6 py-4 bg-neutral-950 border-b border-neutral-800 flex items-center justify-between">
              <h2 className="text-base font-black text-white">
                {editingAttendant ? `Editar Operador: ${editingAttendant.name}` : 'Novo Operador'}
              </h2>
              <button
                type="button"
                onClick={() => setAttendantModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-neutral-800 text-neutral-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAttendant} className="p-6 space-y-4">
              {attError && (
                <div className="p-3 rounded-xl bg-red-950/60 border border-red-800 text-red-200 text-xs font-bold">
                  {attError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="text-xs font-bold text-neutral-300 block mb-1">Empresa *</label>
                  <select
                    required
                    value={attForm.business_id}
                    onChange={e => setAttForm({ ...attForm, business_id: e.target.value })}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                  >
                    {allBusinesses.map(b => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="text-xs font-bold text-neutral-300 block mb-1">Nome Completo *</label>
                  <input
                    type="text"
                    required
                    value={attForm.name}
                    onChange={e => setAttForm({ ...attForm, name: e.target.value })}
                    placeholder="Ex: Maria Souza"
                    className="w-full bg-neutral-950 border border-neutral-800 focus:border-orange-500 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-neutral-300 block mb-1">E-mail de Login *</label>
                  <input
                    type="email"
                    required
                    value={attForm.email}
                    onChange={e => setAttForm({ ...attForm, email: e.target.value })}
                    placeholder="operador@loja.com"
                    className="w-full bg-neutral-950 border border-neutral-800 focus:border-orange-500 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-neutral-300 block mb-1">
                    {editingAttendant ? 'Nova Senha (opcional)' : 'Senha de Acesso *'}
                  </label>
                  <div className="relative">
                    <input
                      type={showAttPass ? 'text' : 'password'}
                      required={!editingAttendant}
                      value={attForm.password}
                      onChange={e => setAttForm({ ...attForm, password: e.target.value })}
                      placeholder={editingAttendant ? 'Deixe vazio p/ manter' : 'Mínimo 4 caracteres'}
                      className="w-full bg-neutral-950 border border-neutral-800 focus:border-orange-500 rounded-xl pl-3.5 pr-10 py-2.5 text-sm text-white outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAttPass(!showAttPass)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white p-1"
                      tabIndex={-1}
                    >
                      {showAttPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-neutral-300 block mb-1">Código Rápido</label>
                  <input
                    type="text"
                    required
                    value={attForm.code}
                    onChange={e => setAttForm({ ...attForm, code: e.target.value })}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-white font-mono outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-neutral-300 block mb-1">Nível de Acesso</label>
                  <select
                    value={attForm.role}
                    onChange={e => setAttForm({ ...attForm, role: e.target.value as any })}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                  >
                    <option value="caixa">Caixa / Gestor da Loja</option>
                    <option value="atendente">Atendente (Apenas PDV)</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={attForm.active}
                  onChange={e => setAttForm({ ...attForm, active: e.target.checked })}
                  className="w-4 h-4 accent-orange-500 rounded"
                />
                <span className="text-xs font-bold text-neutral-300">Operador ativo</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAttendantModalOpen(false)}
                  className="py-2.5 px-4 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-xl text-xs font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingAtt}
                  className="py-2.5 px-5 bg-orange-600 hover:bg-orange-500 text-white rounded-xl text-xs font-black"
                >
                  {savingAtt ? 'Salvando...' : 'Salvar Operador'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================= */}
      {/* MODAL: IN-APP CONFIRMATION                        */}
      {/* ================================================= */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md bg-neutral-900 border border-red-800/60 rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-red-950/60 text-red-400 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-white">{confirmAction.title}</h3>
                <p className="text-xs text-neutral-400 mt-1 leading-relaxed">{confirmAction.description}</p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={processingConfirm}
                onClick={() => setConfirmAction(null)}
                className="py-2.5 px-4 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-xl text-xs font-bold"
              >
                Voltar
              </button>
              <button
                type="button"
                disabled={processingConfirm}
                onClick={executeConfirmedAction}
                className="py-2.5 px-4 bg-red-600 hover:bg-red-500 disabled:bg-neutral-800 text-white rounded-xl text-xs font-black"
              >
                {processingConfirm ? 'Processando...' : confirmAction.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PRINT PORTAL FOR MASTER REPORT */}
      {createPortal(
        <div id="printfood-master-settlement-printable" className="print-ticket-container bg-white text-neutral-900 p-4 font-mono text-xs w-[80mm]">
          <div className="text-center border-b border-dashed border-neutral-400 pb-3 mb-3">
            <div className="text-xl font-black uppercase text-neutral-950">PRINTFOOD</div>
            <div className="text-xs font-bold uppercase mt-1">CONSOLIDADO DE REPASSES</div>
            <div className="text-[10px] uppercase mt-1">{getPeriodLabel()}</div>
            <div className="text-[10px]">
              Imposto: {taxPercent}% | Comissão: {commissionPercent}% ({feeBase === 'gross' ? 'Sobre Bruto' : 'Sobre Stone'})
            </div>
            <div className="text-[10px] mt-0.5">Emitido em: {new Date().toLocaleString('pt-BR')}</div>
          </div>

          <div className="space-y-1 border-b border-dashed border-neutral-400 pb-3 mb-3">
            <div className="flex justify-between font-bold">
              <span>BRUTO GERAL ({totals.ordersCount}x):</span>
              <span>{formatMoney(totals.gross)}</span>
            </div>
            <div className="flex justify-between">
              <span>CONTA STONE:</span>
              <span>{formatMoney(totals.stone)}</span>
            </div>
            <div className="flex justify-between">
              <span>DINHEIRO (LOJAS):</span>
              <span>{formatMoney(totals.cash)}</span>
            </div>
            <div className="flex justify-between">
              <span>IMPOSTO ({taxPercent}%):</span>
              <span>-{formatMoney(totals.tax)}</span>
            </div>
            <div className="flex justify-between">
              <span>COMISSÃO ({commissionPercent}%):</span>
              <span>-{formatMoney(totals.commission)}</span>
            </div>
            <div className="flex justify-between font-black text-sm pt-1">
              <span>TOTAL A REPASSAR:</span>
              <span>{formatMoney(totals.netPayout)}</span>
            </div>
          </div>

          <div className="space-y-2 border-b border-dashed border-neutral-400 pb-3 mb-3">
            {settlementRows
              .filter(r => r.ordersCount > 0)
              .map(r => (
                <div key={r.business.id} className="border-b border-dotted border-neutral-300 pb-1.5">
                  <div className="font-black uppercase">
                    {r.business.name} ({r.ordersCount}x)
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span>Stone: {formatMoney(r.stone)}</span>
                    <span>Din: {formatMoney(r.cash)}</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span>Imposto: -{formatMoney(r.tax)}</span>
                    <span>Comissão: -{formatMoney(r.commission)}</span>
                  </div>
                  <div className="flex justify-between text-[11px] font-bold">
                    <span>LÍQUIDO A REPASSAR:</span>
                    <span>{formatMoney(r.netPayout)}</span>
                  </div>
                </div>
              ))}
          </div>

          <div className="text-center text-[10px] font-bold">
            *** FIM DO RELATÓRIO CONSOLIDADO ***
          </div>
        </div>,
        document.getElementById('printfood-print-section') || document.body
      )}
    </div>
  );
};
