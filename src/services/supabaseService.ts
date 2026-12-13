import { supabase, isSupabaseConfigured, uuidv4 } from '../lib/supabase';
import { Business, Category, Product, Order, OrderItem, Attendant, PrinterConfig, PrintJob, AdminUser, SystemUser } from '../types';
import { DEFAULT_BUSINESS, DEFAULT_CATEGORIES, DEFAULT_PRODUCTS, DEFAULT_ATTENDANTS, DEFAULT_PRINTER_CONFIG, DEFAULT_ADMIN, MASTER_ADMIN_VERIFIER } from '../data/initialData';
import { saveOrderOffline, savePrintJobOffline, getOrdersOffline, getPrintJobsOffline } from '../lib/offlineDb';
import { hashPassword, isPasswordHashed, verifyMasterCredentials, verifyStoredPassword } from '../lib/authCrypto';

const LOCAL_ORDERS_KEY = 'printfood_local_orders';
const LOCAL_BUSINESS_KEY = 'printfood_local_business';
const LOCAL_ATTENDANTS_KEY = 'printfood_local_attendants';
const LOCAL_ACTIVE_ATTENDANT_KEY = 'printfood_active_attendant';
const LOCAL_PRINTER_CONFIG_KEY = 'printfood_printer_config';
const LOCAL_PRINT_JOBS_KEY = 'printfood_local_print_jobs';
const LOCAL_PRODUCTS_KEY = 'printfood_local_products';
const LOCAL_CATEGORIES_KEY = 'printfood_local_categories';
const LOCAL_ADMIN_AUTH_KEY = 'printfood_admin_auth';
const ACTIVE_BUSINESS_ID_KEY = 'printfood_active_business_id';
const BUSINESS_META_KEY = 'printfood_business_meta';
const ORDER_STONE_META_KEY = 'printfood_order_stone_meta';

function saveOrderStoneMeta(
  orderId: string,
  meta: { stone_atk?: string | null; stone_brand?: string | null; stone_auth_code?: string | null }
) {
  if (!meta.stone_atk && !meta.stone_brand && !meta.stone_auth_code) return;
  try {
    const all = JSON.parse(localStorage.getItem(ORDER_STONE_META_KEY) || '{}');
    all[orderId] = { ...(all[orderId] || {}), ...meta };
    localStorage.setItem(ORDER_STONE_META_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
}

function mergeOrderStoneMeta(o: Order): Order {
  try {
    const all = JSON.parse(localStorage.getItem(ORDER_STONE_META_KEY) || '{}');
    const local = all[o.id];
    if (!local) return o;
    return {
      ...o,
      stone_atk: o.stone_atk ?? local.stone_atk ?? null,
      stone_brand: o.stone_brand ?? local.stone_brand ?? null,
      stone_auth_code: o.stone_auth_code ?? local.stone_auth_code ?? null,
    };
  } catch {
    return o;
  }
}

function saveBusinessMeta(id: string, meta: { owner_email?: string | null; access_password?: string | null; stone_code?: string | null }) {
  try {
    const all = JSON.parse(localStorage.getItem(BUSINESS_META_KEY) || '{}');
    all[id] = { ...(all[id] || {}), ...meta };
    localStorage.setItem(BUSINESS_META_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
}

function mergeBusinessMeta(b: Business): Business {
  try {
    const all = JSON.parse(localStorage.getItem(BUSINESS_META_KEY) || '{}');
    const local = all[b.id];
    if (!local) return b;
    return {
      ...b,
      owner_email: b.owner_email ?? local.owner_email ?? null,
      access_password: b.access_password ?? local.access_password ?? null,
      stone_code: b.stone_code ?? local.stone_code ?? null,
    };
  } catch {
    return b;
  }
}

async function saveLocalOrderUnified(newOrder: Order) {
  try {
    await saveOrderOffline(newOrder);
  } catch (e) {
    console.warn('IndexedDB save failed:', e);
  }
  try {
    const localOrders: Order[] = JSON.parse(localStorage.getItem(LOCAL_ORDERS_KEY) || '[]');
    const existingIndex = localOrders.findIndex(o => o.id === newOrder.id);
    if (existingIndex >= 0) {
      localOrders[existingIndex] = newOrder;
    } else {
      localOrders.unshift(newOrder);
    }
    localStorage.setItem(LOCAL_ORDERS_KEY, JSON.stringify(localOrders));
  } catch (e) {
    console.warn('LocalStorage save failed:', e);
  }
}

async function getLocalOrdersUnified(businessId?: string): Promise<Order[]> {
  let orders: Order[] = [];
  try {
    orders = await getOrdersOffline();
  } catch (e) {
    console.warn('IndexedDB read failed:', e);
  }
  if (!orders || orders.length === 0) {
    try {
      const saved = localStorage.getItem(LOCAL_ORDERS_KEY);
      if (saved) {
        orders = JSON.parse(saved);
      }
    } catch (e) {
      console.warn('LocalStorage read failed:', e);
    }
  }
  const list = orders || [];
  return businessId ? list.filter(o => o.business_id === businessId) : list;
}

export const supabaseService = {
  isDemoMode: false,
  lastCleanupTime: 0,

  setDemoMode(enabled: boolean) {
    this.isDemoMode = enabled;
  },

  getActiveBusinessId(): string | null {
    return localStorage.getItem(ACTIVE_BUSINESS_ID_KEY);
  },

  setActiveBusinessId(businessId: string | null) {
    const currentId = localStorage.getItem(ACTIVE_BUSINESS_ID_KEY);
    if (businessId) {
      localStorage.setItem(ACTIVE_BUSINESS_ID_KEY, businessId);
    } else {
      localStorage.removeItem(ACTIVE_BUSINESS_ID_KEY);
    }
    // Ao trocar de empresa, limpa carrinho, atendente e caches da loja anterior; mantém sessão apenas se for Administrador Geral
    if (currentId !== businessId) {
      localStorage.removeItem('printfood_local_cart');
      localStorage.removeItem(LOCAL_ACTIVE_ATTENDANT_KEY);
      localStorage.removeItem(LOCAL_ATTENDANTS_KEY);
      localStorage.removeItem(LOCAL_PRODUCTS_KEY);
      localStorage.removeItem(LOCAL_CATEGORIES_KEY);

      const sessionUser = this.getCurrentSessionUser();
      if (!sessionUser || sessionUser.role !== 'admin_geral') {
        localStorage.removeItem(LOCAL_ADMIN_AUTH_KEY);
        window.dispatchEvent(new CustomEvent('printfood:admin-auth-changed', { detail: null }));
      }
      window.dispatchEvent(new CustomEvent('printfood:attendant-changed', { detail: null }));
    }
    window.dispatchEvent(new CustomEvent('printfood:business-changed', { detail: businessId }));
  },

  async listBusinesses(): Promise<{ data: Business[]; error: any }> {
    if (this.isDemoMode || !isSupabaseConfigured()) {
      const saved = localStorage.getItem(LOCAL_BUSINESS_KEY);
      return { data: saved ? [JSON.parse(saved)] : [DEFAULT_BUSINESS], error: null };
    }

    try {
      const { data, error } = await supabase
        .from('business')
        .select('*')
        .order('created_at', { ascending: true });
      if (error) return { data: [], error };
      return { data: (data || []).map(mergeBusinessMeta), error: null };
    } catch (err) {
      return { data: [], error: err };
    }
  },

  async getBusiness(): Promise<{ data: Business | null; error: any }> {
    if (this.isDemoMode || !isSupabaseConfigured()) {
      const saved = localStorage.getItem(LOCAL_BUSINESS_KEY);
      return { data: saved ? JSON.parse(saved) : DEFAULT_BUSINESS, error: null };
    }

    try {
      const activeId = this.getActiveBusinessId();
      if (activeId) {
        const { data, error } = await supabase
          .from('business')
          .select('*')
          .eq('id', activeId)
          .maybeSingle();
        if (error) return { data: null, error };
        if (data) {
          const merged = mergeBusinessMeta(data);
          localStorage.setItem(LOCAL_BUSINESS_KEY, JSON.stringify(merged));
          return { data: merged, error: null };
        }
        // ID salvo não existe mais no banco -> limpa seleção
        localStorage.removeItem(ACTIVE_BUSINESS_ID_KEY);
      }

      // Verifica conexão e se há empresas cadastradas; retorna null para abrir o seletor multiempresa
      const { error } = await supabase.from('business').select('id').limit(1);
      if (error) return { data: null, error };
      return { data: null, error: null };
    } catch (err) {
      return { data: null, error: err };
    }
  },

  async createBusiness(payload: {
    name: string;
    document?: string;
    phone?: string;
    owner_email?: string;
    access_password?: string;
    stone_code?: string;
  }): Promise<{ data: Business | null; error: any }> {
    const newId = uuidv4();
    const rawPass = (payload.access_password || '').trim();
    const hashedAccessPass = rawPass ? await hashPassword(rawPass, 'printfood-biz-v1') : null;

    const record: any = {
      id: newId,
      name: payload.name.trim(),
      document: (payload.document || '').trim() || null,
      phone: (payload.phone || '').trim() || null,
      owner_email: (payload.owner_email || '').trim().toLowerCase() || null,
      access_password: hashedAccessPass,
      stone_code: (payload.stone_code || '').trim() || null,
    };

    saveBusinessMeta(newId, {
      owner_email: record.owner_email,
      access_password: record.access_password,
      stone_code: record.stone_code,
    });

    try {
      const { data, error } = await supabase.from('business').insert([record]).select().single();
      if (error) {
        if (
          error.code === '42703' ||
          error.code === 'PGRST204' ||
          (error.message && (error.message.includes('column') || error.message.includes('owner_email') || error.message.includes('access_password') || error.message.includes('stone_code')))
        ) {
          const coreRecord = {
            id: newId,
            name: record.name,
            document: record.document,
            phone: record.phone,
          };
          const { data: retryData, error: retryError } = await supabase
            .from('business')
            .insert([coreRecord])
            .select()
            .single();
          if (retryError) return { data: null, error: retryError };
          const merged = mergeBusinessMeta(retryData);
          return { data: merged, error: null };
        }
        return { data: null, error };
      }

      const merged = mergeBusinessMeta(data);
      return { data: merged, error: null };
    } catch (err) {
      return { data: null, error: err };
    }
  },

  async updateBusiness(business: Business): Promise<Business> {
    const rawPass = (business.access_password || '').trim();
    const normalizedPass = rawPass
      ? isPasswordHashed(rawPass)
        ? rawPass
        : await hashPassword(rawPass, 'printfood-biz-v1')
      : null;

    const updatedBiz: Business = {
      ...business,
      owner_email: (business.owner_email || '').trim().toLowerCase() || null,
      access_password: normalizedPass,
      stone_code: (business.stone_code || '').trim() || null,
    };

    saveBusinessMeta(updatedBiz.id, {
      owner_email: updatedBiz.owner_email || null,
      access_password: updatedBiz.access_password || null,
      stone_code: updatedBiz.stone_code || null,
    });
    const activeBizId = this.getActiveBusinessId();
    if (!activeBizId || activeBizId === updatedBiz.id) {
      localStorage.setItem(LOCAL_BUSINESS_KEY, JSON.stringify(updatedBiz));
    }
    
    if (!this.isDemoMode && isSupabaseConfigured()) {
      try {
        const updatePayload: any = {
          name: updatedBiz.name,
          document: updatedBiz.document,
          phone: updatedBiz.phone,
          owner_email: updatedBiz.owner_email || null,
          access_password: updatedBiz.access_password || null,
          stone_code: updatedBiz.stone_code || null,
        };
        const { data, error } = await supabase
          .from('business')
          .update(updatePayload)
          .eq('id', updatedBiz.id)
          .select()
          .single();

        if (error && (error.code === '42703' || error.code === 'PGRST204' || (error.message && error.message.includes('column')))) {
          const { data: retryData } = await supabase
            .from('business')
            .update({
              name: business.name,
              document: business.document,
              phone: business.phone,
            })
            .eq('id', business.id)
            .select()
            .single();
          if (retryData) return mergeBusinessMeta(retryData);
        }
        if (data) return mergeBusinessMeta(data);
      } catch (err) {
        console.warn('Supabase business update failed, using local:', err);
      }
    }
    return updatedBiz;
  },

  async deleteBusiness(businessId: string): Promise<{ success: boolean; error?: any }> {
    try {
      const metaAll = JSON.parse(localStorage.getItem(BUSINESS_META_KEY) || '{}');
      delete metaAll[businessId];
      localStorage.setItem(BUSINESS_META_KEY, JSON.stringify(metaAll));
    } catch {
      // ignore
    }

    if (this.getActiveBusinessId() === businessId) {
      this.setActiveBusinessId(null);
      localStorage.removeItem(LOCAL_BUSINESS_KEY);
    }

    // Limpa pedidos locais dessa empresa
    try {
      const localOrders: Order[] = JSON.parse(localStorage.getItem(LOCAL_ORDERS_KEY) || '[]');
      const remaining = localOrders.filter(o => o.business_id !== businessId);
      localStorage.setItem(LOCAL_ORDERS_KEY, JSON.stringify(remaining));
    } catch {
      // ignore
    }

    if (!this.isDemoMode && isSupabaseConfigured()) {
      try {
        // Remove registros filhos primeiro para garantir exclusão mesmo sem CASCADE configurado
        await supabase.from('print_jobs').delete().eq('business_id', businessId);
        await supabase.from('attendants').delete().eq('business_id', businessId);
        await supabase.from('products').delete().eq('business_id', businessId);
        await supabase.from('categories').delete().eq('business_id', businessId);

        const { data: bizOrders } = await supabase
          .from('orders')
          .select('id')
          .eq('business_id', businessId);
        if (bizOrders && bizOrders.length > 0) {
          const orderIds = bizOrders.map((o: any) => o.id);
          await supabase.from('order_items').delete().in('order_id', orderIds);
          await supabase.from('orders').delete().eq('business_id', businessId);
        }

        const { error } = await supabase.from('business').delete().eq('id', businessId);
        if (error) return { success: false, error };
      } catch (err) {
        return { success: false, error: err };
      }
    }

    window.dispatchEvent(new CustomEvent('printfood:business-deleted', { detail: { id: businessId } }));
    return { success: true };
  },

  async getCategories(businessId: string, _force?: boolean): Promise<Category[]> {
    if (this.isDemoMode || !isSupabaseConfigured()) {
      const saved = localStorage.getItem(LOCAL_CATEGORIES_KEY);
      return saved ? JSON.parse(saved) : DEFAULT_CATEGORIES;
    }

    try {
      const { data, error } = await supabase
        .from('categories')
        .select('*')
        .eq('business_id', businessId)
        .order('display_order');
      
      if (error) {
        const saved = localStorage.getItem(LOCAL_CATEGORIES_KEY);
        return saved ? JSON.parse(saved) : DEFAULT_CATEGORIES;
      }
      return data || [];
    } catch {
      const saved = localStorage.getItem(LOCAL_CATEGORIES_KEY);
      return saved ? JSON.parse(saved) : DEFAULT_CATEGORIES;
    }
  },

  async getAllCategoriesForMaster(): Promise<Category[]> {
    if (this.isDemoMode || !isSupabaseConfigured()) {
      const saved = localStorage.getItem(LOCAL_CATEGORIES_KEY);
      return saved ? JSON.parse(saved) : DEFAULT_CATEGORIES;
    }

    try {
      const { data, error } = await supabase
        .from('categories')
        .select('*')
        .order('display_order');
      if (error) throw error;
      return data || [];
    } catch {
      const saved = localStorage.getItem(LOCAL_CATEGORIES_KEY);
      return saved ? JSON.parse(saved) : DEFAULT_CATEGORIES;
    }
  },

  async saveCategory(categoryData: {
    id?: string;
    business_id: string;
    name: string;
    display_order?: number;
    active?: boolean;
  }): Promise<Category> {
    const category: Category = {
      id: categoryData.id || uuidv4(),
      business_id: categoryData.business_id,
      name: categoryData.name.trim(),
      display_order: Number(categoryData.display_order) || 1,
      active: categoryData.active !== undefined ? categoryData.active : true
    };
    const activeBizId = this.getActiveBusinessId();
    if (!activeBizId || activeBizId === category.business_id) {
      const categories = await this.getCategories(category.business_id);
      const existingIndex = categories.findIndex(c => c.id === category.id);
      const updated = existingIndex >= 0
        ? categories.map(c => c.id === category.id ? category : c)
        : [...categories, category];
      localStorage.setItem(LOCAL_CATEGORIES_KEY, JSON.stringify(updated));
    }

    if (!this.isDemoMode && isSupabaseConfigured()) {
      try {
        await supabase.from('categories').upsert([category]);
      } catch (err) {
        console.warn('Erro ao salvar categoria no Supabase:', err);
      }
    }

    window.dispatchEvent(new CustomEvent('printfood:categories-updated', { detail: category }));
    return category;
  },

  async deleteCategory(id: string): Promise<boolean> {
    const categories = JSON.parse(localStorage.getItem(LOCAL_CATEGORIES_KEY) || JSON.stringify(DEFAULT_CATEGORIES));
    const updated = categories.filter((c: Category) => c.id !== id);
    localStorage.setItem(LOCAL_CATEGORIES_KEY, JSON.stringify(updated));

    if (!this.isDemoMode && isSupabaseConfigured()) {
      try {
        await supabase.from('products').update({ category_id: null }).eq('category_id', id);
        await supabase.from('categories').delete().eq('id', id);
      } catch (err) {
        console.warn('Erro ao deletar categoria no Supabase:', err);
      }
    }

    window.dispatchEvent(new CustomEvent('printfood:categories-updated', { detail: { id, deleted: true } }));
    window.dispatchEvent(new CustomEvent('printfood:products-updated', { detail: { categoryDeleted: id } }));
    return true;
  },

  async seedInitialData(): Promise<{ data: Business | null; error: any }> {
    if (this.isDemoMode || !isSupabaseConfigured()) {
      localStorage.setItem(LOCAL_BUSINESS_KEY, JSON.stringify(DEFAULT_BUSINESS));
      return { data: DEFAULT_BUSINESS, error: null };
    }

    try {
      const { data: businessData, error: bError } = await supabase.from('business').insert([{
        name: 'Meu Estabelecimento',
        document: '',
        phone: ''
      }]).select().single();

      if (bError || !businessData) return { data: null, error: bError };

      localStorage.setItem(LOCAL_BUSINESS_KEY, JSON.stringify(businessData));
      localStorage.setItem(LOCAL_CATEGORIES_KEY, JSON.stringify([]));
      localStorage.setItem(LOCAL_PRODUCTS_KEY, JSON.stringify([]));
      localStorage.setItem(LOCAL_ATTENDANTS_KEY, JSON.stringify([]));

      return { data: businessData, error: null };
    } catch (err) {
      return { data: null, error: err };
    }
  },

  async getProducts(businessId: string, _force?: boolean): Promise<Product[]> {
    if (this.isDemoMode || !isSupabaseConfigured()) {
      const saved = localStorage.getItem(LOCAL_PRODUCTS_KEY);
      return saved ? JSON.parse(saved) : DEFAULT_PRODUCTS;
    }

    try {
      const { data, error } = await supabase
        .from('products')
        .select('*')
        .eq('business_id', businessId)
        .order('name');
      
      if (error) {
        const saved = localStorage.getItem(LOCAL_PRODUCTS_KEY);
        return saved ? JSON.parse(saved) : DEFAULT_PRODUCTS;
      }
      return data || [];
    } catch {
      const saved = localStorage.getItem(LOCAL_PRODUCTS_KEY);
      return saved ? JSON.parse(saved) : DEFAULT_PRODUCTS;
    }
  },

  async getAllProductsForMaster(): Promise<Product[]> {
    if (this.isDemoMode || !isSupabaseConfigured()) {
      const saved = localStorage.getItem(LOCAL_PRODUCTS_KEY);
      return saved ? JSON.parse(saved) : DEFAULT_PRODUCTS;
    }

    try {
      const { data, error } = await supabase
        .from('products')
        .select('*')
        .order('name');
      if (error) throw error;
      return data || [];
    } catch {
      const saved = localStorage.getItem(LOCAL_PRODUCTS_KEY);
      return saved ? JSON.parse(saved) : DEFAULT_PRODUCTS;
    }
  },

  getLocalProducts(): Product[] {
    const saved = localStorage.getItem(LOCAL_PRODUCTS_KEY);
    return saved ? JSON.parse(saved) : DEFAULT_PRODUCTS;
  },

  getLocalCategories(): Category[] {
    const saved = localStorage.getItem(LOCAL_CATEGORIES_KEY);
    return saved ? JSON.parse(saved) : DEFAULT_CATEGORIES;
  },

  async saveProduct(productData: {
    id?: string;
    business_id: string;
    category_id?: string | null;
    name: string;
    description?: string | null;
    price: number;
    active?: boolean;
    display_order?: number;
  }): Promise<Product> {
    const cleanProduct: Product = {
      id: productData.id || uuidv4(),
      business_id: productData.business_id,
      category_id: productData.category_id || null,
      name: productData.name.trim(),
      description: productData.description?.trim() || null,
      price: Number(productData.price) || 0,
      active: productData.active !== undefined ? productData.active : true,
      display_order: Number(productData.display_order) || 1
    };

    const activeBizId = this.getActiveBusinessId();
    if (!activeBizId || activeBizId === cleanProduct.business_id) {
      const local = this.getLocalProducts();
      const existingIdx = local.findIndex(p => p.id === cleanProduct.id);
      const updatedLocal = existingIdx >= 0
        ? local.map(p => p.id === cleanProduct.id ? cleanProduct : p)
        : [...local, cleanProduct];
      localStorage.setItem(LOCAL_PRODUCTS_KEY, JSON.stringify(updatedLocal));
    }

    if (!this.isDemoMode && isSupabaseConfigured()) {
      try {
        await supabase.from('products').upsert([cleanProduct]);
      } catch (err) {
        console.warn('Fallback to local product saving:', err);
      }
    }

    window.dispatchEvent(new CustomEvent('printfood:products-updated', { detail: cleanProduct }));
    return cleanProduct;
  },

  async deleteProduct(id: string): Promise<boolean> {
    const local = this.getLocalProducts();
    const filtered = local.filter(p => p.id !== id);
    localStorage.setItem(LOCAL_PRODUCTS_KEY, JSON.stringify(filtered));

    if (!this.isDemoMode && isSupabaseConfigured()) {
      try {
        await supabase.from('products').delete().eq('id', id);
      } catch (err) {
        console.warn('Erro ao deletar produto no Supabase:', err);
      }
    }

    window.dispatchEvent(new CustomEvent('printfood:products-updated', { detail: { id, deleted: true } }));
    return true;
  },

  async toggleProductActive(id: string, active: boolean): Promise<boolean> {
    const local = this.getLocalProducts();
    const updated = local.map(p => p.id === id ? { ...p, active } : p);
    localStorage.setItem(LOCAL_PRODUCTS_KEY, JSON.stringify(updated));

    if (!this.isDemoMode && isSupabaseConfigured()) {
      try {
        await supabase.from('products').update({ active }).eq('id', id);
      } catch (err) {
        console.warn('Erro ao alternar status do produto no Supabase:', err);
      }
    }

    window.dispatchEvent(new CustomEvent('printfood:products-updated', { detail: { id, active } }));
    return true;
  },

  async getTodayOrders(businessId: string): Promise<Order[]> {
    if (this.isDemoMode || !isSupabaseConfigured()) {
      const allOrders = await getLocalOrdersUnified(businessId);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      return allOrders.filter(o => new Date(o.created_at || Date.now()) >= today).map(mergeOrderStoneMeta);
    }

    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      
      const { data, error } = await supabase
        .from('orders')
        .select('*')
        .eq('business_id', businessId)
        .gte('created_at', today.toISOString())
        .order('created_at', { ascending: false });
      
      if (error) throw error;

      if (data) {
        const merged = data.map(mergeOrderStoneMeta);
        for (const order of merged) {
          await saveLocalOrderUnified(order);
        }
        return merged;
      }
      return [];
    } catch (err) {
      console.warn('Erro ao buscar pedidos do dia no Supabase, usando cache local:', err);
      const allOrders = await getLocalOrdersUnified(businessId);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      return allOrders.filter(o => new Date(o.created_at || Date.now()) >= today).map(mergeOrderStoneMeta);
    }
  },

  async getAllOrders(businessId: string): Promise<Order[]> {
    if (this.isDemoMode || !isSupabaseConfigured()) {
      return (await getLocalOrdersUnified(businessId)).map(mergeOrderStoneMeta);
    }

    try {
      const { data, error } = await supabase
        .from('orders')
        .select('*')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      if (data) return data.map(mergeOrderStoneMeta);
      return [];
    } catch (err) {
      console.warn('Erro ao buscar todos os pedidos no Supabase, usando cache local:', err);
      return (await getLocalOrdersUnified(businessId)).map(mergeOrderStoneMeta);
    }
  },

  async getAllOrdersForMaster(): Promise<Order[]> {
    if (this.isDemoMode || !isSupabaseConfigured()) {
      return (await getLocalOrdersUnified()).map(mergeOrderStoneMeta);
    }

    try {
      const { data, error } = await supabase
        .from('orders')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      if (data) return data.map(mergeOrderStoneMeta);
      return [];
    } catch (err) {
      console.warn('Erro ao buscar consolidado master no Supabase, usando cache local:', err);
      return (await getLocalOrdersUnified()).map(mergeOrderStoneMeta);
    }
  },

  async deleteOrder(orderId: string): Promise<boolean> {
    try {
      const localOrders: Order[] = JSON.parse(localStorage.getItem(LOCAL_ORDERS_KEY) || '[]');
      localStorage.setItem(LOCAL_ORDERS_KEY, JSON.stringify(localOrders.filter(o => o.id !== orderId)));
    } catch {
      // ignore
    }

    try {
      const { getDB } = await import('../lib/offlineDb');
      const db = await getDB();
      await db.delete('orders', orderId);
    } catch {
      // ignore
    }

    if (!this.isDemoMode && isSupabaseConfigured()) {
      try {
        await supabase.from('order_items').delete().eq('order_id', orderId);
        const { error } = await supabase.from('orders').delete().eq('id', orderId);
        if (error) throw error;
      } catch (err) {
        console.warn('Erro ao excluir pedido no Supabase:', err);
        return false;
      }
    }

    window.dispatchEvent(new CustomEvent('printfood:order-updated', { detail: { id: orderId, deleted: true } }));
    return true;
  },

  async createOrder(
    orderData: Omit<Order, 'id' | 'created_at' | 'ticket_number'>, 
    items: Omit<OrderItem, 'id' | 'order_id'>[]
  ): Promise<Order | null> {
    const allOrders = await getLocalOrdersUnified(orderData.business_id);
    const nextNumber = String(allOrders.length + 1).padStart(3, '0');

    if (this.isDemoMode || !isSupabaseConfigured()) {
      const newOrder: Order = {
        id: uuidv4(),
        business_id: orderData.business_id,
        ticket_number: nextNumber,
        total: orderData.total,
        payment_method: orderData.payment_method,
        payment_status: orderData.payment_status,
        order_status: orderData.order_status,
        customer_name: orderData.customer_name,
        attendant_name: orderData.attendant_name || null,
        stone_atk: orderData.stone_atk || null,
        stone_brand: orderData.stone_brand || null,
        stone_auth_code: orderData.stone_auth_code || null,
        created_at: new Date().toISOString()
      };
      saveOrderStoneMeta(newOrder.id, {
        stone_atk: newOrder.stone_atk,
        stone_brand: newOrder.stone_brand,
        stone_auth_code: newOrder.stone_auth_code,
      });
      await saveLocalOrderUnified(newOrder);
      window.dispatchEvent(new CustomEvent('printfood:order-created', { detail: newOrder }));
      return newOrder;
    }

    try {
      const { count } = await supabase
        .from('orders')
        .select('*', { count: 'exact', head: true })
        .eq('business_id', orderData.business_id);
      
      const nextTicketNumber = String((count || 0) + 1).padStart(3, '0');

      const insertPayload = { ...orderData, ticket_number: nextTicketNumber };
      let orderResult: Order | null = null;

      const { data: order, error: oError } = await supabase
        .from('orders')
        .insert([insertPayload])
        .select()
        .single();

      if (oError) {
        if (
          oError.code === '42703' ||
          oError.code === 'PGRST204' ||
          (oError.message && (
            oError.message.includes('column') ||
            oError.message.includes('stone_atk') ||
            oError.message.includes('stone_brand') ||
            oError.message.includes('stone_auth_code')
          ))
        ) {
          const corePayload = { ...insertPayload };
          delete (corePayload as any).stone_atk;
          delete (corePayload as any).stone_brand;
          delete (corePayload as any).stone_auth_code;

          const { data: retryOrder, error: retryErr } = await supabase
            .from('orders')
            .insert([corePayload])
            .select()
            .single();

          if (retryErr || !retryOrder) throw retryErr;
          orderResult = retryOrder;
        } else {
          throw oError;
        }
      } else {
        orderResult = order;
      }

      if (!orderResult) throw new Error('Falha ao criar pedido');

      saveOrderStoneMeta(orderResult.id, {
        stone_atk: orderData.stone_atk || null,
        stone_brand: orderData.stone_brand || null,
        stone_auth_code: orderData.stone_auth_code || null,
      });

      const mergedOrder = mergeOrderStoneMeta(orderResult);
      await saveLocalOrderUnified(mergedOrder);

      const itemsToInsert = items.map(item => ({
        ...item,
        order_id: mergedOrder.id
      }));

      await supabase.from('order_items').insert(itemsToInsert);

      window.dispatchEvent(new CustomEvent('printfood:order-created', { detail: mergedOrder }));
      return mergedOrder;
    } catch (err) {
      console.warn('Fallback para armazenamento local unificado:', err);
      const newOrder: Order = {
        id: uuidv4(),
        business_id: orderData.business_id,
        ticket_number: nextNumber,
        total: orderData.total,
        payment_method: orderData.payment_method,
        payment_status: orderData.payment_status,
        order_status: orderData.order_status,
        customer_name: orderData.customer_name,
        attendant_name: orderData.attendant_name || null,
        stone_atk: orderData.stone_atk || null,
        stone_brand: orderData.stone_brand || null,
        stone_auth_code: orderData.stone_auth_code || null,
        created_at: new Date().toISOString()
      };
      saveOrderStoneMeta(newOrder.id, {
        stone_atk: newOrder.stone_atk,
        stone_brand: newOrder.stone_brand,
        stone_auth_code: newOrder.stone_auth_code,
      });
      await saveLocalOrderUnified(newOrder);
      window.dispatchEvent(new CustomEvent('printfood:order-created', { detail: newOrder }));
      return newOrder;
    }
  },

  async updateOrderStatus(orderId: string, newStatus: string): Promise<boolean> {
    // Always update local unified store first for instant UI reaction
    const allOrders = await getLocalOrdersUnified();
    const updatedOrders = allOrders.map(o => o.id === orderId ? { ...o, order_status: newStatus } : o);
    const targetOrder = updatedOrders.find(o => o.id === orderId);
    if (targetOrder) {
      await saveLocalOrderUnified(targetOrder);
    }
    window.dispatchEvent(new CustomEvent('printfood:order-updated', { detail: { id: orderId, status: newStatus } }));

    if (this.isDemoMode || !isSupabaseConfigured()) {
      return true;
    }

    try {
      const { error } = await supabase.from('orders').update({ order_status: newStatus }).eq('id', orderId);
      if (error) throw error;
      return true;
    } catch (err) {
      console.warn('Supabase status update failed, local updated:', err);
      return true;
    }
  },

  async cancelOrderPayment(orderId: string): Promise<boolean> {
    const allOrders = await getLocalOrdersUnified();
    const updatedOrders = allOrders.map(o =>
      o.id === orderId ? { ...o, order_status: 'cancelado', payment_status: 'cancelled' } : o
    );
    const targetOrder = updatedOrders.find(o => o.id === orderId);
    if (targetOrder) {
      await saveLocalOrderUnified(targetOrder);
    }
    window.dispatchEvent(
      new CustomEvent('printfood:order-updated', {
        detail: { id: orderId, status: 'cancelado', payment_status: 'cancelled' },
      })
    );

    if (this.isDemoMode || !isSupabaseConfigured()) {
      return true;
    }

    try {
      const { error } = await supabase
        .from('orders')
        .update({ order_status: 'cancelado', payment_status: 'cancelled' })
        .eq('id', orderId);
      if (error) throw error;
      return true;
    } catch (err) {
      console.warn('Supabase cancelOrderPayment failed, local updated:', err);
      return true;
    }
  },

  // ----------------------------------------------------
  // ATENDENTES / OPERADORES
  // ----------------------------------------------------
  async getAttendants(businessId: string): Promise<Attendant[]> {
    if (this.isDemoMode || !isSupabaseConfigured()) {
      const saved = localStorage.getItem(LOCAL_ATTENDANTS_KEY);
      return saved ? JSON.parse(saved) : DEFAULT_ATTENDANTS;
    }

    try {
      const { data, error } = await supabase
        .from('attendants')
        .select('*')
        .eq('business_id', businessId)
        .order('name');
      
      if (error) {
        const saved = localStorage.getItem(LOCAL_ATTENDANTS_KEY);
        return saved ? JSON.parse(saved) : DEFAULT_ATTENDANTS;
      }

      // Mescla com cache local para recuperar email/senha se a tabela do Supabase não possuir essas colunas
      const localAttendants: Attendant[] = JSON.parse(localStorage.getItem(LOCAL_ATTENDANTS_KEY) || '[]');
      const mergedData = (data || []).map((att: any) => {
        const local = localAttendants.find(l => l.id === att.id);
        return {
          ...att,
          email: att.email || (local && local.email) || `${att.name.toLowerCase().replace(/\s+/g, '')}@printfood.com`,
          password: att.password || (local && local.password) || '123456'
        };
      });

      return mergedData;
    } catch {
      const saved = localStorage.getItem(LOCAL_ATTENDANTS_KEY);
      return saved ? JSON.parse(saved) : DEFAULT_ATTENDANTS;
    }
  },

  async getAllAttendantsForMaster(): Promise<Attendant[]> {
    if (this.isDemoMode || !isSupabaseConfigured()) {
      const saved = localStorage.getItem(LOCAL_ATTENDANTS_KEY);
      return saved ? JSON.parse(saved) : DEFAULT_ATTENDANTS;
    }

    try {
      const { data, error } = await supabase
        .from('attendants')
        .select('*')
        .order('name');
      if (error) throw error;
      const localAttendants: Attendant[] = JSON.parse(localStorage.getItem(LOCAL_ATTENDANTS_KEY) || '[]');
      return (data || []).map((att: any) => {
        const local = localAttendants.find(l => l.id === att.id);
        return {
          ...att,
          email: att.email || (local && local.email) || `${att.name.toLowerCase().replace(/\s+/g, '')}@printfood.com`,
          password: att.password || (local && local.password) || '',
        };
      });
    } catch {
      const saved = localStorage.getItem(LOCAL_ATTENDANTS_KEY);
      return saved ? JSON.parse(saved) : DEFAULT_ATTENDANTS;
    }
  },

  async saveAttendant(attendant: Partial<Attendant> & { business_id: string }): Promise<Attendant | null> {
    const isNew = !attendant.id;
    const attendantId = attendant.id || uuidv4();
    const rawPassword = (attendant.password || '').trim();
    const hashedAttendantPass = rawPassword
      ? isPasswordHashed(rawPassword)
        ? rawPassword
        : await hashPassword(rawPassword, 'printfood-att-v1')
      : await hashPassword('123456', 'printfood-att-v1');

    const attendantToSave: Attendant = {
      id: attendantId,
      business_id: attendant.business_id,
      name: attendant.name || 'Novo Atendente',
      email: (attendant.email || '').trim().toLowerCase() || `${(attendant.name || '').toLowerCase().replace(/\s+/g, '')}@printfood.com`,
      password: hashedAttendantPass,
      code: attendant.code || String(Math.floor(10 + Math.random() * 90)),
      role: attendant.role === 'caixa' ? 'caixa' : 'atendente',
      active: attendant.active !== undefined ? attendant.active : true,
      created_at: attendant.created_at || new Date().toISOString()
    };

    if (this.isDemoMode || !isSupabaseConfigured()) {
      const attendants: Attendant[] = JSON.parse(localStorage.getItem(LOCAL_ATTENDANTS_KEY) || JSON.stringify(DEFAULT_ATTENDANTS));
      const index = attendants.findIndex(a => a.id === attendantToSave.id);
      if (index >= 0) {
        attendants[index] = attendantToSave;
      } else {
        attendants.push(attendantToSave);
      }
      localStorage.setItem(LOCAL_ATTENDANTS_KEY, JSON.stringify(attendants));
      return attendantToSave;
    }

    try {
      let result;
      if (isNew) {
        const { data, error } = await supabase.from('attendants').insert([attendantToSave]).select().single();
        if (error) {
          // Auto-healer: se falhar por falta da coluna email/senha no Supabase, limpa e tenta novamente
          if (error.code === '42703' || (error.message && (error.message.includes('column') || error.message.includes('email') || error.message.includes('password')))) {
            console.warn('Tabela attendants não possui coluna email ou password no Supabase. Salvando de forma compatível.');
            const cleanAttendant = { ...attendantToSave };
            delete (cleanAttendant as any).email;
            delete (cleanAttendant as any).password;
            
            const { data: retryData, error: retryError } = await supabase.from('attendants').insert([cleanAttendant]).select().single();
            if (retryError) throw retryError;
            result = { ...retryData, email: attendantToSave.email, password: attendantToSave.password };
          } else {
            throw error;
          }
        } else {
          result = data;
        }
      } else {
        const { data, error } = await supabase.from('attendants').update(attendantToSave).eq('id', attendantToSave.id).select().single();
        if (error) {
          // Auto-healer: se falhar por falta da coluna email/senha no Supabase, limpa e tenta novamente
          if (error.code === '42703' || (error.message && (error.message.includes('column') || error.message.includes('email') || error.message.includes('password')))) {
            console.warn('Tabela attendants não possui coluna email ou password no Supabase. Atualizando de forma compatível.');
            const cleanAttendant = { ...attendantToSave };
            delete (cleanAttendant as any).email;
            delete (cleanAttendant as any).password;

            const { data: retryData, error: retryError } = await supabase.from('attendants').update(cleanAttendant).eq('id', attendantToSave.id).select().single();
            if (retryError) throw retryError;
            result = { ...retryData, email: attendantToSave.email, password: attendantToSave.password };
          } else {
            throw error;
          }
        } else {
          result = data;
        }
      }

      // Garante salvamento no cache local para preservar e-mail e senha no dispositivo
      const localAttendants: Attendant[] = JSON.parse(localStorage.getItem(LOCAL_ATTENDANTS_KEY) || '[]');
      const index = localAttendants.findIndex(a => a.id === result.id);
      const fullResult = { ...result, email: attendantToSave.email, password: attendantToSave.password };
      if (index >= 0) {
        localAttendants[index] = fullResult;
      } else {
        localAttendants.push(fullResult);
      }
      localStorage.setItem(LOCAL_ATTENDANTS_KEY, JSON.stringify(localAttendants));

      return fullResult;
    } catch (err) {
      console.warn('Fallback local para salvar atendente:', err);
      const attendants: Attendant[] = JSON.parse(localStorage.getItem(LOCAL_ATTENDANTS_KEY) || JSON.stringify(DEFAULT_ATTENDANTS));
      const index = attendants.findIndex(a => a.id === attendantToSave.id);
      if (index >= 0) {
        attendants[index] = attendantToSave;
      } else {
        attendants.push(attendantToSave);
      }
      localStorage.setItem(LOCAL_ATTENDANTS_KEY, JSON.stringify(attendants));
      return attendantToSave;
    }
  },

  async deleteAttendant(id: string): Promise<boolean> {
    if (this.isDemoMode || !isSupabaseConfigured()) {
      const attendants: Attendant[] = JSON.parse(localStorage.getItem(LOCAL_ATTENDANTS_KEY) || JSON.stringify(DEFAULT_ATTENDANTS));
      const filtered = attendants.filter(a => a.id !== id);
      localStorage.setItem(LOCAL_ATTENDANTS_KEY, JSON.stringify(filtered));
      return true;
    }

    try {
      const { error } = await supabase.from('attendants').delete().eq('id', id);
      if (error) throw error;
      return true;
    } catch {
      const attendants: Attendant[] = JSON.parse(localStorage.getItem(LOCAL_ATTENDANTS_KEY) || JSON.stringify(DEFAULT_ATTENDANTS));
      const filtered = attendants.filter(a => a.id !== id);
      localStorage.setItem(LOCAL_ATTENDANTS_KEY, JSON.stringify(filtered));
      return true;
    }
  },

  getActiveAttendant(): Attendant | null {
    const saved = localStorage.getItem(LOCAL_ACTIVE_ATTENDANT_KEY);
    return saved ? JSON.parse(saved) : (DEFAULT_ATTENDANTS[0] || null);
  },

  setActiveAttendant(attendant: Attendant | null) {
    if (!attendant) {
      localStorage.removeItem(LOCAL_ACTIVE_ATTENDANT_KEY);
      // Sem atendente específico (Caixa Central), restaura perfil local se estava como celular
      const currentConfig = this.getPrinterConfig();
      if (currentConfig.targetMode === 'mobile_send_to_pc') {
        this.savePrinterConfig({ ...currentConfig, targetMode: 'local' });
      }
    } else {
      localStorage.setItem(LOCAL_ACTIVE_ATTENDANT_KEY, JSON.stringify(attendant));
      const currentConfig = this.getPrinterConfig();
      if (currentConfig.targetMode === 'stone_smartpos') {
        this.savePrinterConfig({
          ...currentConfig,
          stationName: `Stone (${attendant.name})`
        });
      } else if (attendant.role === 'atendente' || attendant.id !== 'att-caixa-1') {
        // Se for um atendente cadastrado (celular), configura automaticamente o perfil como Móvel -> PC
        this.savePrinterConfig({
          ...currentConfig,
          targetMode: 'mobile_send_to_pc',
          stationName: `Celular (${attendant.name})`
        });
      }
    }
    window.dispatchEvent(new CustomEvent('printfood:attendant-changed', { detail: attendant }));
  },

  // ----------------------------------------------------
  // CONFIGURAÇÃO DE IMPRESSORA & ESTAÇÃO
  // ----------------------------------------------------
  getPrinterConfig(): PrinterConfig {
    const saved = localStorage.getItem(LOCAL_PRINTER_CONFIG_KEY);
    if (saved) {
      try {
        const parsed = { ...DEFAULT_PRINTER_CONFIG, ...JSON.parse(saved) };
        if (parsed.paperWidth !== '58mm' && parsed.paperWidth !== '80mm') {
          parsed.paperWidth = '80mm';
        }
        return parsed;
      } catch {
        return DEFAULT_PRINTER_CONFIG;
      }
    }
    return DEFAULT_PRINTER_CONFIG;
  },

  savePrinterConfig(config: PrinterConfig): void {
    localStorage.setItem(LOCAL_PRINTER_CONFIG_KEY, JSON.stringify(config));
    window.dispatchEvent(new CustomEvent('printfood:printer-config-changed', { detail: config }));
  },

  // ----------------------------------------------------
  // IMPRESSÃO REMOTA: CELULAR -> PC SPOOLER
  // ----------------------------------------------------
  async dispatchRemotePrintJob(jobData: Omit<PrintJob, 'id' | 'created_at' | 'status'>): Promise<PrintJob> {
    const newJob: PrintJob = {
      ...jobData,
      id: uuidv4(),
      status: 'pending',
      created_at: new Date().toISOString()
    };

    // Sempre salva localmente e dispara evento para testes na mesma máquina / rede
    const localJobs: PrintJob[] = JSON.parse(localStorage.getItem(LOCAL_PRINT_JOBS_KEY) || '[]');
    localJobs.unshift(newJob);
    if (localJobs.length > 50) localJobs.pop();
    localStorage.setItem(LOCAL_PRINT_JOBS_KEY, JSON.stringify(localJobs));
    
    window.dispatchEvent(new CustomEvent('printfood:remote-print-job', { detail: newJob }));

    // Se o Supabase estiver configurado e não estiver em modo demo puro, insere na tabela para sincronia entre celular e PC
    if (!this.isDemoMode && isSupabaseConfigured()) {
      try {
        await supabase.from('print_jobs').insert([{
          id: newJob.id,
          business_id: newJob.business_id,
          order_id: newJob.order_id,
          ticket_number: newJob.ticket_number,
          source_device: newJob.source_device,
          attendant_name: newJob.attendant_name,
          customer_name: newJob.customer_name,
          payload: {
            items: newJob.items,
            total: newJob.total,
            payment_method: newJob.payment_method
          },
          status: 'pending'
        }]);
      } catch (err) {
        console.warn('Erro ao sincronizar job remoto com Supabase:', err);
      }
    }

    return newJob;
  },

  async getPrintJobs(businessId: string): Promise<PrintJob[]> {
    // Tenta limpar jobs expirados antes de retornar a lista
    await this.cleanupExpiredPrintJobs(businessId);

    if (this.isDemoMode || !isSupabaseConfigured()) {
      const saved = localStorage.getItem(LOCAL_PRINT_JOBS_KEY);
      return saved ? JSON.parse(saved) : [];
    }

    try {
      const { data, error } = await supabase
        .from('print_jobs')
        .select('*')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
        .limit(30);

      if (error || !data) {
        return await getPrintJobsOffline();
      }

      const jobs = data.map((d: any) => ({
        id: d.id,
        business_id: d.business_id,
        order_id: d.order_id,
        ticket_number: d.ticket_number,
        source_device: d.source_device,
        attendant_name: d.attendant_name,
        customer_name: d.customer_name,
        items: d.payload?.items || [],
        total: d.payload?.total || 0,
        payment_method: d.payload?.payment_method || 'outro',
        status: d.status,
        created_at: d.created_at
      }));

      for (const job of jobs) {
        await savePrintJobOffline(job);
      }
      return jobs;
    } catch {
      return await getPrintJobsOffline();
    }
  },

  async updatePrintJobStatus(jobId: string, status: 'pending' | 'printed' | 'failed'): Promise<boolean> {
    const localJobs: PrintJob[] = JSON.parse(localStorage.getItem(LOCAL_PRINT_JOBS_KEY) || '[]');
    const updated = localJobs.map(j => j.id === jobId ? { ...j, status } : j);
    localStorage.setItem(LOCAL_PRINT_JOBS_KEY, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent('printfood:print-job-updated', { detail: { id: jobId, status } }));

    if (!this.isDemoMode && isSupabaseConfigured()) {
      try {
        await supabase.from('print_jobs').update({ status }).eq('id', jobId);
      } catch (err) {
        console.warn('Erro ao atualizar status do job no Supabase:', err);
      }
    }
    return true;
  },

  async clearPrintJobs(businessId: string): Promise<boolean> {
    localStorage.removeItem(LOCAL_PRINT_JOBS_KEY);
    if (!this.isDemoMode && isSupabaseConfigured()) {
      try {
        await supabase.from('print_jobs').delete().eq('business_id', businessId);
      } catch (err) {
        console.warn('Erro ao limpar jobs no Supabase:', err);
      }
    }
    return true;
  },

  async cleanupExpiredPrintJobs(businessId: string): Promise<void> {
    const now = Date.now();
    // Executa a limpeza a cada 10 minutos no máximo para evitar excesso de requisições
    if (now - this.lastCleanupTime < 10 * 60 * 1000) return;
    this.lastCleanupTime = now;

    const config = this.getPrinterConfig();
    const hours = config.autoCleanupHours || 0;
    if (hours <= 0) return;

    const cutoff = new Date();
    cutoff.setHours(cutoff.getHours() - hours);
    const cutoffIso = cutoff.toISOString();

    // 1. Limpeza no LocalStorage
    const localJobsRaw = localStorage.getItem(LOCAL_PRINT_JOBS_KEY);
    if (localJobsRaw) {
      try {
        const localJobs: PrintJob[] = JSON.parse(localJobsRaw);
        const filteredJobs = localJobs.filter(job => {
          // Mantém jobs já impressos ou falhados, limpa apenas pendentes antigos
          if (job.status !== 'pending') return true;
          return new Date(job.created_at) >= cutoff;
        });
        if (filteredJobs.length !== localJobs.length) {
          localStorage.setItem(LOCAL_PRINT_JOBS_KEY, JSON.stringify(filteredJobs));
        }
      } catch (e) {
        /* ignore */
      }
    }

    // 2. Limpeza no Supabase
    if (!this.isDemoMode && isSupabaseConfigured()) {
      try {
        await supabase
          .from('print_jobs')
          .delete()
          .eq('business_id', businessId)
          .eq('status', 'pending')
          .lt('created_at', cutoffIso);
      } catch (err) {
        console.warn('Erro ao limpar jobs expirados no Supabase:', err);
      }
    }
  },

  async backupRecentOrdersToOffline(businessId: string): Promise<number> {
    if (this.isDemoMode || !isSupabaseConfigured()) return 0;

    try {
      // Backup das últimas 24 horas para garantir que o histórico recente esteja offline
      const yesterday = new Date();
      yesterday.setHours(yesterday.getHours() - 24);
      
      const { data, error } = await supabase
        .from('orders')
        .select('*')
        .eq('business_id', businessId)
        .gte('created_at', yesterday.toISOString());
      
      if (error) throw error;
      
      if (data && data.length > 0) {
        let backedUpCount = 0;
        for (const order of data) {
          await saveOrderOffline(order);
          backedUpCount++;
        }
        return backedUpCount;
      }
      return 0;
    } catch (err) {
      console.warn('Falha ao realizar backup automático para IndexedDB:', err);
      return 0;
    }
  },

  // ==========================================
  // AUTENTICAÇÃO DO ADMINISTRADOR GERAL
  // ==========================================
  getMasterAdminInfo(): { email: string; name: string; role: 'admin_geral' } {
    return DEFAULT_ADMIN;
  },

  getCurrentAdmin(): AdminUser | null {
    try {
      const saved = localStorage.getItem(LOCAL_ADMIN_AUTH_KEY);
      if (!saved) return null;
      const parsed: SystemUser = JSON.parse(saved);
      if (parsed && parsed.email) {
        return parsed;
      }
    } catch {
      /* ignore */
    }
    return null;
  },

  getCurrentUser(): SystemUser | null {
    return this.getCurrentAdmin() as any;
  },

  getCurrentSessionUser(): SystemUser | null {
    try {
      const saved = localStorage.getItem(LOCAL_ADMIN_AUTH_KEY);
      if (!saved) return null;
      const parsed: SystemUser = JSON.parse(saved);
      if (parsed && parsed.email) {
        return parsed;
      }
    } catch {
      /* ignore */
    }
    return null;
  },

  isAdminAuthenticated(): boolean {
    const user = this.getCurrentSessionUser();
    return !!user && (user.role === 'admin_geral' || user.role === 'caixa');
  },

  isUserAdmin(): boolean {
    return this.isAdminAuthenticated();
  },

  isUserAtendente(): boolean {
    const user = this.getCurrentSessionUser();
    return !!user && user.role === 'atendente';
  },

  async login(
    emailInput: string,
    passwordInput: string,
    scopeBusinessId?: string
  ): Promise<{ success: boolean; user?: SystemUser; business?: Business | null; error?: string }> {
    const cleanEmail = (emailInput || '').trim().toLowerCase();
    const cleanPassword = (passwordInput || '').trim();

    if (!cleanEmail || !cleanPassword) {
      return { success: false, error: 'Informe o e-mail e a senha de acesso.' };
    }

    // 1. Administrador Geral (Master)
    const isMasterMatch = await verifyMasterCredentials(
      cleanEmail,
      cleanPassword,
      MASTER_ADMIN_VERIFIER.email,
      MASTER_ADMIN_VERIFIER.passwordHash
    );
    if (isMasterMatch) {
      const user: SystemUser = {
        email: MASTER_ADMIN_VERIFIER.email,
        name: DEFAULT_ADMIN.name,
        role: 'admin_geral',
        authenticated_at: new Date().toISOString(),
      };

      localStorage.setItem(LOCAL_ADMIN_AUTH_KEY, JSON.stringify(user));
      window.dispatchEvent(new CustomEvent('printfood:admin-auth-changed', { detail: user }));
      return { success: true, user, business: null };
    }

    // Carrega lista de restaurantes para login multiempresa automático
    let allBusinesses: Business[] = [];
    try {
      const { data } = await this.listBusinesses();
      allBusinesses = data || [];
    } catch {
      allBusinesses = [];
    }

    // 2. Dono / Gestor da Loja (owner_email + access_password)
    const candidateBusinesses = scopeBusinessId
      ? allBusinesses.filter(b => b.id === scopeBusinessId)
      : allBusinesses;

    for (const biz of candidateBusinesses) {
      if (
        biz.owner_email &&
        biz.access_password &&
        biz.owner_email.trim().toLowerCase() === cleanEmail
      ) {
        const passOk = await verifyStoredPassword(cleanPassword, biz.access_password, 'printfood-biz-v1');
        if (passOk) {
          const user: SystemUser = {
            email: biz.owner_email,
            name: `Gestor • ${biz.name}`,
            role: 'caixa',
            business_id: biz.id,
            authenticated_at: new Date().toISOString(),
          };
          if (!scopeBusinessId) {
            localStorage.setItem(ACTIVE_BUSINESS_ID_KEY, biz.id);
            localStorage.setItem(LOCAL_BUSINESS_KEY, JSON.stringify(biz));
          }
          localStorage.setItem(LOCAL_ADMIN_AUTH_KEY, JSON.stringify(user));
          window.dispatchEvent(new CustomEvent('printfood:admin-auth-changed', { detail: user }));
          return { success: true, user, business: biz };
        }
      }
    }

    // 3. Atendentes e Caixas cadastrados (globalmente na tela de login, ou isolados em scopeBusinessId)
    try {
      let attendantsList: Attendant[] = [];
      const saved = localStorage.getItem(LOCAL_ATTENDANTS_KEY);
      if (saved) {
        try {
          attendantsList = JSON.parse(saved);
        } catch {
          attendantsList = DEFAULT_ATTENDANTS;
        }
      }

      if (isSupabaseConfigured() && !this.isDemoMode) {
        try {
          let query = supabase.from('attendants').select('*').eq('active', true);
          if (scopeBusinessId) {
            query = query.eq('business_id', scopeBusinessId);
          }
          const { data } = await query;
          if (data && data.length > 0) {
            attendantsList = data;
          }
        } catch {
          /* fallback para cache local */
        }
      }

      const emailCandidates = attendantsList.filter(
        a =>
          a.active !== false &&
          (!scopeBusinessId || a.business_id === scopeBusinessId) &&
          (a.email || '').trim().toLowerCase() === cleanEmail
      );

      for (const candidate of emailCandidates) {
        const passOk = await verifyStoredPassword(cleanPassword, candidate.password, 'printfood-att-v1');
        if (passOk) {
          const matchedBiz = allBusinesses.find(b => b.id === candidate.business_id) || null;
          const user: SystemUser = {
            id: candidate.id,
            email: candidate.email,
            name: candidate.name,
            role: candidate.role === 'caixa' ? 'caixa' : 'atendente',
            business_id: candidate.business_id,
            authenticated_at: new Date().toISOString(),
          };

          if (!scopeBusinessId && matchedBiz) {
            localStorage.setItem(ACTIVE_BUSINESS_ID_KEY, matchedBiz.id);
            localStorage.setItem(LOCAL_BUSINESS_KEY, JSON.stringify(matchedBiz));
          }
          localStorage.setItem(LOCAL_ADMIN_AUTH_KEY, JSON.stringify(user));
          this.setActiveAttendant(candidate);
          window.dispatchEvent(new CustomEvent('printfood:admin-auth-changed', { detail: user }));
          return { success: true, user, business: matchedBiz };
        }
      }
    } catch (err) {
      console.warn('Erro ao validar credenciais:', err);
    }

    // 4. Fallback: Supabase Auth nativo
    if (isSupabaseConfigured()) {
      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password: cleanPassword,
        });

        if (!error && data?.user) {
          const role =
            cleanEmail === MASTER_ADMIN_VERIFIER.email.toLowerCase()
              ? 'admin_geral'
              : ((data.user.user_metadata?.role as any) || 'caixa');
          const bizId = data.user.user_metadata?.business_id as string | undefined;
          const matchedBiz = bizId ? allBusinesses.find(b => b.id === bizId) || null : null;

          if (scopeBusinessId && role !== 'admin_geral' && bizId !== scopeBusinessId) {
            return {
              success: false,
              error: 'Este usuário não pertence a este restaurante.',
            };
          }

          const user: SystemUser = {
            id: data.user.id,
            email: data.user.email || cleanEmail,
            name: data.user.user_metadata?.name || 'Operador',
            role,
            business_id: bizId,
            authenticated_at: new Date().toISOString(),
          };
          if (!scopeBusinessId && matchedBiz) {
            localStorage.setItem(ACTIVE_BUSINESS_ID_KEY, matchedBiz.id);
            localStorage.setItem(LOCAL_BUSINESS_KEY, JSON.stringify(matchedBiz));
          }
          localStorage.setItem(LOCAL_ADMIN_AUTH_KEY, JSON.stringify(user));
          window.dispatchEvent(new CustomEvent('printfood:admin-auth-changed', { detail: user }));
          return { success: true, user, business: matchedBiz };
        }
      } catch {
        /* ignore */
      }
    }

    return {
      success: false,
      error: 'E-mail ou senha inválidos. Verifique suas credenciais.',
    };
  },

  async loginAdmin(
    emailInput: string,
    passwordInput: string
  ): Promise<{ success: boolean; admin?: AdminUser; error?: string }> {
    const res = await this.login(emailInput, passwordInput);
    if (res.success && res.user) {
      return {
        success: true,
        admin: {
          email: res.user.email,
          name: res.user.name,
          role: res.user.role,
          authenticated_at: res.user.authenticated_at,
        },
      };
    }
    return { success: false, error: res.error };
  },

  logout(): void {
    localStorage.removeItem(LOCAL_ADMIN_AUTH_KEY);
    localStorage.removeItem(LOCAL_ACTIVE_ATTENDANT_KEY);
    localStorage.removeItem(ACTIVE_BUSINESS_ID_KEY);
    localStorage.removeItem(LOCAL_BUSINESS_KEY);
    localStorage.removeItem('printfood_local_cart');
    if (isSupabaseConfigured()) {
      try {
        supabase.auth.signOut();
      } catch {
        /* ignore */
      }
    }
    window.dispatchEvent(new CustomEvent('printfood:attendant-changed', { detail: null }));
    window.dispatchEvent(new CustomEvent('printfood:admin-auth-changed', { detail: null }));
    window.dispatchEvent(new CustomEvent('printfood:business-changed', { detail: null }));
  },

  logoutAdmin(): void {
    this.logout();
  }
};
