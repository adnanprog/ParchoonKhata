import { StatusBar } from 'expo-status-bar';
import Constants from 'expo-constants';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  ImageBackground,
  Linking,
  Modal,
  NativeModules,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';

function resolveApiBaseUrl() {
  const envUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
  if (envUrl) return envUrl;
  const extraUrl = Constants?.expoConfig?.extra?.apiBaseUrl;
  if (extraUrl) return String(extraUrl).replace(/\/+$/, '');

  const hostCandidates = [
    Constants?.expoConfig?.hostUri,
    Constants?.manifest2?.extra?.expoClient?.hostUri,
    Constants?.manifest?.debuggerHost,
    NativeModules?.SourceCode?.scriptURL,
  ].filter(Boolean);

  for (const candidate of hostCandidates) {
    const value = String(candidate);
    const schemeMatch = value.match(/^[a-z]+:\/\/([^/:]+)/i);
    if (schemeMatch?.[1]) return `http://${schemeMatch[1]}:4000`;

    const hostOnlyMatch = value.match(/^([^/:]+):\d+$/i);
    if (hostOnlyMatch?.[1]) return `http://${hostOnlyMatch[1]}:4000`;
  }

  return 'http://127.0.0.1:4000';
}

const API_BASE_URL = resolveApiBaseUrl();

export default function App() {
  const [screen, setScreen] = useState('home');
  const [showSplash, setShowSplash] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setShowSplash(false);
    }, 1800);

    return () => clearTimeout(timer);
  }, []);

  if (showSplash) {
    return (
      <ImageBackground
        source={require('./assets/splashscreen.jpg')}
        style={styles.appSplash}
        resizeMode="cover"
      />
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />
      {screen === 'home' && <HomeScreen onNavigate={setScreen} />}
      {screen === 'items' && <ItemsScreen onBack={() => setScreen('home')} />}
      {screen === 'parties' && <PartiesScreen onBack={() => setScreen('home')} />}
      {screen === 'grn' && <GrnScreen onBack={() => setScreen('home')} />}
      {screen === 'sales' && <SalesScreen onBack={() => setScreen('home')} />}
    </SafeAreaView>
  );
}

function HomeScreen({ onNavigate }) {
  const [summary, setSummary] = useState(null);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [reorderPage, setReorderPage] = useState(1);
  const [reorderData, setReorderData] = useState({
    items: [],
    page: 1,
    total_pages: 1,
  });
  const [loadingReorder, setLoadingReorder] = useState(false);

  const loadSummary = useCallback(async () => {
    setLoadingSummary(true);
    try {
      const response = await fetch(`${API_BASE_URL}/dashboard/summary`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Failed to load dashboard');
      setSummary(result.data || null);
    } catch (_error) {
      setSummary(null);
    } finally {
      setLoadingSummary(false);
    }
  }, []);

  const loadReorderPage = useCallback(async (page) => {
    setLoadingReorder(true);
    try {
      const response = await fetch(
        `${API_BASE_URL}/dashboard/reorder-items?page=${page}&limit=5`
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Failed to load reorder items');
      setReorderData({
        items: result.data.items || [],
        page: result.data.page || 1,
        total_pages: result.data.total_pages || 1,
      });
      setReorderPage(result.data.page || 1);
    } catch (_error) {
      setReorderData({ items: [], page: 1, total_pages: 1 });
    } finally {
      setLoadingReorder(false);
    }
  }, []);

  const openReorderPdf = useCallback(async () => {
    const url = `${API_BASE_URL}/dashboard/reorder-items/pdf`;
    const supported = await Linking.canOpenURL(url);
    if (!supported) {
      Alert.alert('Unable to open', 'Could not open PDF link on this device.');
      return;
    }
    await Linking.openURL(url);
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);
  useEffect(() => {
    loadReorderPage(reorderPage);
  }, [loadReorderPage, reorderPage]);

  return (
    <View style={styles.homeWrap}>
      <Text style={styles.title}>Parchoon Khata</Text>
      <Text style={styles.subtitle}>Choose an option</Text>

      <View style={styles.tileRow}>
        <View style={[styles.tileCard, styles.tileCardSales]}>
          <Text style={styles.tileLabel}>Today's Sales</Text>
          <Text style={styles.tileValue}>
            {loadingSummary ? '...' : summary ? summary.today_sales_total : '-'}
          </Text>
          <Text style={styles.tileMeta}>
            Bills: {loadingSummary ? '...' : summary ? summary.today_sales_count : '-'}
          </Text>
        </View>
        <View style={[styles.tileCard, styles.tileCardPurchase]}>
          <Text style={styles.tileLabel}>Today's Purchase</Text>
          <Text style={styles.tileValue}>
            {loadingSummary ? '...' : summary ? summary.today_purchase_total : '-'}
          </Text>
          <Text style={styles.tileMeta}>
            GRNs: {loadingSummary ? '...' : summary ? summary.today_purchase_count : '-'}
          </Text>
        </View>
      </View>
      <TouchableOpacity style={styles.refreshSummaryBtn} onPress={loadSummary}>
        <Text style={styles.refreshSummaryText}>Refresh Dashboard</Text>
      </TouchableOpacity>

      <View style={styles.lowStockWrap}>
        <Text style={styles.sectionTitle}>Reorder Needed</Text>
        {loadingReorder ? (
          <Text style={styles.tileMeta}>Loading low-stock items...</Text>
        ) : reorderData.items?.length ? (
          reorderData.items.map((item, index) => (
            <View
              key={item.id}
              style={[
                styles.lowStockRow,
                index % 2 === 0 ? styles.gridRowEven : styles.gridRowOdd,
              ]}
            >
              <View style={styles.lowStockLeft}>
                <Text style={styles.lowStockName}>{item.name}</Text>
                <Text style={styles.meta}>
                  Stock: {item.current_stock} {item.unit} | Reorder at: {item.reorder_level}
                </Text>
              </View>
              <View style={styles.lowStockRight}>
                <Text style={styles.lowStockQtyLabel}>Suggested</Text>
                <Text style={styles.lowStockQtyValue}>{item.suggested_reorder_qty}</Text>
              </View>
            </View>
          ))
        ) : (
          <Text style={styles.tileMeta}>No items currently below reorder level.</Text>
        )}
        <View style={styles.pagerRow}>
          <TouchableOpacity
            style={[
              styles.pageBtn,
              reorderData.page <= 1 && styles.buttonDisabled,
            ]}
            onPress={() => loadReorderPage(reorderData.page - 1)}
            disabled={reorderData.page <= 1}
          >
            <Text style={styles.pageBtnText}>Previous 5</Text>
          </TouchableOpacity>
          <Text style={styles.pageInfo}>
            Page {reorderData.page} / {reorderData.total_pages}
          </Text>
          <TouchableOpacity
            style={[
              styles.pageBtn,
              reorderData.page >= reorderData.total_pages && styles.buttonDisabled,
            ]}
            onPress={() => loadReorderPage(reorderData.page + 1)}
            disabled={reorderData.page >= reorderData.total_pages}
          >
            <Text style={styles.pageBtnText}>Next 5</Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity style={styles.pdfBtn} onPress={openReorderPdf}>
          <Text style={styles.pdfBtnText}>Download Today Reorder PDF</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.navRow}>
        <TouchableOpacity style={styles.navButton} onPress={() => onNavigate('items')}>
          <Text style={styles.navButtonTitle}>Items</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navButton} onPress={() => onNavigate('parties')}>
          <Text style={styles.navButtonTitle}>Parties</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.navRow}>
        <TouchableOpacity style={styles.navButton} onPress={() => onNavigate('grn')}>
          <Text style={styles.navButtonTitle}>GRN</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navButton} onPress={() => onNavigate('sales')}>
          <Text style={styles.navButtonTitle}>Sales</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function ItemsScreen({ onBack }) {
  const [items, setItems] = useState([]);
  const [editingItemId, setEditingItemId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [barcode, setBarcode] = useState('');
  const [unit, setUnit] = useState('pcs');
  const [salesPrice, setSalesPrice] = useState('0');
  const [currentStock, setCurrentStock] = useState('0');
  const [minLevel, setMinLevel] = useState('0');
  const [maxLevel, setMaxLevel] = useState('100');
  const [reorderLevel, setReorderLevel] = useState('20');
  const [permission, requestPermission] = useCameraPermissions();
  const [scannerVisible, setScannerVisible] = useState(false);
  const [hasScanned, setHasScanned] = useState(false);

  const canSave = useMemo(() => name.trim().length > 0 && !saving, [name, saving]);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/items`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Failed to fetch items');
      setItems(Array.isArray(result.data) ? result.data : []);
    } catch (error) {
      Alert.alert('Error', error.message || 'Could not load items.');
    } finally {
      setLoading(false);
    }
  }, []);

  const resetForm = useCallback(() => {
    setEditingItemId(null);
    setName('');
    setBarcode('');
    setUnit('pcs');
    setSalesPrice('0');
    setCurrentStock('0');
    setMinLevel('0');
    setMaxLevel('100');
    setReorderLevel('20');
  }, []);

  const saveItem = useCallback(async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        barcode: barcode.trim() || null,
        unit: unit.trim() || 'pcs',
        sales_price: Number(salesPrice || 0),
        min_level: Number(minLevel || 0),
        max_level: Number(maxLevel || 0),
        reorder_level: Number(reorderLevel || 0),
        current_stock: Number(currentStock || 0),
        is_active: 1,
      };

      const isEdit = Boolean(editingItemId);
      const response = await fetch(`${API_BASE_URL}/items${isEdit ? `/${editingItemId}` : ''}`, {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `Failed to ${isEdit ? 'update' : 'create'} item`);
      resetForm();
      await loadItems();
    } catch (error) {
      Alert.alert('Error', error.message || `Could not ${editingItemId ? 'update' : 'create'} item.`);
    } finally {
      setSaving(false);
    }
  }, [barcode, canSave, currentStock, editingItemId, loadItems, maxLevel, minLevel, name, reorderLevel, resetForm, salesPrice, unit]);

  const startEditItem = useCallback((item) => {
    setEditingItemId(item.id);
    setName(item.name || '');
    setBarcode(item.barcode || '');
    setUnit(item.unit || 'pcs');
    setSalesPrice(String(item.sales_price ?? 0));
    setCurrentStock(String(item.current_stock ?? 0));
    setMinLevel(String(item.min_level ?? 0));
    setMaxLevel(String(item.max_level ?? 0));
    setReorderLevel(String(item.reorder_level ?? 0));
  }, []);

  const deleteItem = useCallback((item) => {
    Alert.alert(
      'Delete Item',
      `Delete "${item.name}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const response = await fetch(`${API_BASE_URL}/items/${item.id}`, { method: 'DELETE' });
              const result = await response.json();
              if (!response.ok) throw new Error(result.error || 'Failed to delete item');
              if (editingItemId === item.id) resetForm();
              await loadItems();
            } catch (error) {
              Alert.alert('Delete blocked', error.message || 'Could not delete item.');
            }
          },
        },
      ]
    );
  }, [editingItemId, loadItems, resetForm]);

  const openScanner = useCallback(async () => {
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        Alert.alert('Camera permission needed', 'Please allow camera permission to scan barcodes.');
        return;
      }
    }
    setHasScanned(false);
    setScannerVisible(true);
  }, [permission?.granted, requestPermission]);

  const onBarcodeScanned = useCallback(
    ({ data }) => {
      if (hasScanned) return;
      setHasScanned(true);
      setBarcode(data || '');
      setScannerVisible(false);
    },
    [hasScanned]
  );

  return (
    <View style={styles.screenWrap}>
      <Header title="Item Master" onBack={onBack} />
      <Text style={styles.apiText}>API: {API_BASE_URL}</Text>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.formCard}>
          <Text style={styles.fieldLabel}>Item Name</Text>
          <TextInput value={name} onChangeText={setName} placeholder="Item name (required)" style={styles.input} />
          <Text style={styles.fieldLabel}>Barcode</Text>
          <TextInput value={barcode} onChangeText={setBarcode} placeholder="Barcode (optional)" style={styles.input} />
          <TouchableOpacity style={styles.scanButton} onPress={openScanner}>
            <Text style={styles.scanButtonText}>Scan Barcode</Text>
          </TouchableOpacity>
          <Text style={styles.fieldLabel}>Unit</Text>
          <TextInput value={unit} onChangeText={setUnit} placeholder="Unit" style={styles.input} />
          <Text style={styles.fieldLabel}>Sales Price</Text>
          <TextInput value={salesPrice} onChangeText={setSalesPrice} placeholder="Sales price" keyboardType="numeric" style={styles.input} />
          <Text style={styles.fieldLabel}>Current Stock</Text>
          <TextInput value={currentStock} onChangeText={setCurrentStock} placeholder="Current stock" keyboardType="numeric" style={styles.input} />
          <Text style={styles.fieldLabel}>Min Level</Text>
          <TextInput value={minLevel} onChangeText={setMinLevel} placeholder="Min level" keyboardType="numeric" style={styles.input} />
          <Text style={styles.fieldLabel}>Max Level</Text>
          <TextInput value={maxLevel} onChangeText={setMaxLevel} placeholder="Max level" keyboardType="numeric" style={styles.input} />
          <Text style={styles.fieldLabel}>Reorder Level</Text>
          <TextInput value={reorderLevel} onChangeText={setReorderLevel} placeholder="Reorder level" keyboardType="numeric" style={styles.input} />

          <View style={styles.row}>
            <TouchableOpacity style={styles.secondaryButton} onPress={loadItems}>
              <Text style={styles.secondaryButtonText}>{loading ? 'Refreshing...' : 'Refresh'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.primaryButton, !canSave && styles.buttonDisabled]} onPress={saveItem} disabled={!canSave}>
              <Text style={styles.primaryButtonText}>{saving ? 'Saving...' : editingItemId ? 'Update Item' : 'Add Item'}</Text>
            </TouchableOpacity>
          </View>
          {editingItemId ? (
            <TouchableOpacity style={styles.secondaryButton} onPress={resetForm}>
              <Text style={styles.secondaryButtonText}>Cancel Edit</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {loading ? (
          <ActivityIndicator size="large" color="#0f766e" />
        ) : (
          <FlatList
            data={items}
            keyExtractor={(item) => String(item.id)}
            scrollEnabled={false}
            contentContainerStyle={styles.list}
            ListEmptyComponent={<Text style={styles.empty}>No items yet.</Text>}
            renderItem={({ item, index }) => (
              <View
                style={[
                  styles.itemCard,
                  index % 2 === 0 ? styles.gridRowEven : styles.gridRowOdd,
                ]}
              >
                <Text style={styles.itemName}>{item.name}</Text>
                <Text style={styles.meta}>ID: {item.id}</Text>
                <Text style={styles.meta}>Barcode: {item.barcode || '-'}</Text>
                <Text style={styles.meta}>Stock: {item.current_stock} {item.unit}</Text>
                <Text style={styles.meta}>Sales Price: {item.sales_price}</Text>
                <View style={styles.actionRow}>
                  <TouchableOpacity style={styles.iconEditBtn} onPress={() => startEditItem(item)}>
                    <Text style={styles.iconBtnText}>✎ Edit</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.iconDeleteBtn} onPress={() => deleteItem(item)}>
                    <Text style={styles.iconDeleteText}>🗑 Delete</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          />
        )}
      </ScrollView>

      <Modal visible={scannerVisible} animationType="slide">
        <SafeAreaView style={styles.scannerContainer}>
          <Text style={styles.scannerTitle}>Scan Barcode</Text>
          <View style={styles.cameraWrap}>
            <CameraView
              style={styles.camera}
              barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'qr'] }}
              onBarcodeScanned={onBarcodeScanned}
            />
          </View>
          <TouchableOpacity style={styles.secondaryButton} onPress={() => setScannerVisible(false)}>
            <Text style={styles.secondaryButtonText}>Close Scanner</Text>
          </TouchableOpacity>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

function PartiesScreen({ onBack }) {
  const [partyType, setPartyType] = useState('SUPPLIER');
  const [editingPartyId, setEditingPartyId] = useState(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [parties, setParties] = useState([]);

  const loadParties = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/parties?type=${partyType}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Failed to load parties');
      setParties(Array.isArray(result.data) ? result.data : []);
    } catch (error) {
      Alert.alert('Error', error.message || 'Could not load parties.');
    } finally {
      setLoading(false);
    }
  }, [partyType]);

  useEffect(() => {
    loadParties();
  }, [loadParties]);

  const resetPartyForm = useCallback(() => {
    setEditingPartyId(null);
    setName('');
    setPhone('');
    setAddress('');
  }, []);

  const saveParty = useCallback(async () => {
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      const isEdit = Boolean(editingPartyId);
      const response = await fetch(`${API_BASE_URL}/parties${isEdit ? `/${editingPartyId}` : ''}`, {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: partyType,
          name: name.trim(),
          phone: phone.trim() || null,
          address: address.trim() || null,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `Failed to ${isEdit ? 'update' : 'create'} party`);
      resetPartyForm();
      await loadParties();
    } catch (error) {
      Alert.alert('Error', error.message || `Could not ${editingPartyId ? 'update' : 'create'} party.`);
    } finally {
      setSaving(false);
    }
  }, [address, editingPartyId, loadParties, name, partyType, phone, resetPartyForm, saving]);

  const startEditParty = useCallback((party) => {
    setEditingPartyId(party.id);
    setPartyType(party.type);
    setName(party.name || '');
    setPhone(party.phone || '');
    setAddress(party.address || '');
  }, []);

  const deleteParty = useCallback((party) => {
    Alert.alert(
      'Delete Party',
      `Delete "${party.name}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const response = await fetch(`${API_BASE_URL}/parties/${party.id}`, { method: 'DELETE' });
              const result = await response.json();
              if (!response.ok) throw new Error(result.error || 'Failed to delete party');
              if (editingPartyId === party.id) resetPartyForm();
              await loadParties();
            } catch (error) {
              Alert.alert('Delete blocked', error.message || 'Could not delete party.');
            }
          },
        },
      ]
    );
  }, [editingPartyId, loadParties, resetPartyForm]);

  return (
    <View style={styles.screenWrap}>
      <Header title="Customer/Supplier" onBack={onBack} />
      <Text style={styles.apiText}>API: {API_BASE_URL}</Text>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>Party Type</Text>
          <View style={styles.row}>
            <TouchableOpacity style={[styles.secondaryButton, partyType === 'SUPPLIER' && styles.primaryButton]} onPress={() => setPartyType('SUPPLIER')}>
              <Text style={partyType === 'SUPPLIER' ? styles.primaryButtonText : styles.secondaryButtonText}>Supplier</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.secondaryButton, partyType === 'CUSTOMER' && styles.primaryButton]} onPress={() => setPartyType('CUSTOMER')}>
              <Text style={partyType === 'CUSTOMER' ? styles.primaryButtonText : styles.secondaryButtonText}>Customer</Text>
            </TouchableOpacity>
          </View>
          <TextInput value={name} onChangeText={setName} placeholder={`${partyType} name`} style={styles.input} />
          <TextInput value={phone} onChangeText={setPhone} placeholder="Phone" style={styles.input} />
          <TextInput value={address} onChangeText={setAddress} placeholder="Address" style={styles.input} />
          <View style={styles.row}>
            <TouchableOpacity style={styles.secondaryButton} onPress={loadParties}>
              <Text style={styles.secondaryButtonText}>{loading ? 'Refreshing...' : 'Refresh'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.primaryButton, (!name.trim() || saving) && styles.buttonDisabled]} onPress={saveParty} disabled={!name.trim() || saving}>
              <Text style={styles.primaryButtonText}>{saving ? 'Saving...' : editingPartyId ? 'Update' : 'Add'}</Text>
            </TouchableOpacity>
          </View>
          {editingPartyId ? (
            <TouchableOpacity style={styles.secondaryButton} onPress={resetPartyForm}>
              <Text style={styles.secondaryButtonText}>Cancel Edit</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {parties.length === 0 ? (
          <Text style={styles.empty}>No {partyType.toLowerCase()}s yet.</Text>
        ) : (
          parties.map((party, index) => (
            <View key={party.id} style={[styles.itemCard, index % 2 === 0 ? styles.gridRowEven : styles.gridRowOdd]}>
              <Text style={styles.itemName}>{party.name}</Text>
              <Text style={styles.meta}>Type: {party.type}</Text>
              <Text style={styles.meta}>Phone: {party.phone || '-'}</Text>
              <Text style={styles.meta}>Address: {party.address || '-'}</Text>
              <View style={styles.actionRow}>
                <TouchableOpacity style={styles.iconEditBtn} onPress={() => startEditParty(party)}>
                  <Text style={styles.iconBtnText}>✎ Edit</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.iconDeleteBtn} onPress={() => deleteParty(party)}>
                  <Text style={styles.iconDeleteText}>🗑 Delete</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

function GrnScreen({ onBack }) {
  const [saving, setSaving] = useState(false);
  const [grnNo, setGrnNo] = useState('');
  const [suppliers, setSuppliers] = useState([]);
  const [selectedSupplier, setSelectedSupplier] = useState(null);
  const [supplierSearch, setSupplierSearch] = useState('');
  const [grnDate, setGrnDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');

  const [selectedItem, setSelectedItem] = useState(null);
  const [qty, setQty] = useState('1');
  const [rate, setRate] = useState('0');
  const [cartLines, setCartLines] = useState([]);

  const [searchText, setSearchText] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);

  const [permission, requestPermission] = useCameraPermissions();
  const [scannerVisible, setScannerVisible] = useState(false);
  const [hasScanned, setHasScanned] = useState(false);

  const canAddLine = useMemo(() => selectedItem && Number(qty) > 0 && Number(rate) >= 0, [selectedItem, qty, rate]);
  const canSubmit = useMemo(() => selectedSupplier && grnDate.trim() && cartLines.length > 0 && !saving, [selectedSupplier, grnDate, cartLines.length, saving]);

  const loadNextNumber = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/grn/next-number`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Failed to load GRN number');
      setGrnNo(result.data.next_grn_no);
    } catch (_error) {
      setGrnNo('');
    }
  }, []);

  const loadSuppliers = useCallback(async () => {
    try {
      const q = supplierSearch.trim();
      const response = await fetch(`${API_BASE_URL}/parties?type=SUPPLIER${q ? `&search=${encodeURIComponent(q)}` : ''}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Failed to load suppliers');
      setSuppliers(Array.isArray(result.data) ? result.data : []);
    } catch (_error) {
      setSuppliers([]);
    }
  }, [supplierSearch]);

  const searchItems = useCallback(async () => {
    if (!searchText.trim()) {
      setSearchResults([]);
      return;
    }

    setSearching(true);
    try {
      const response = await fetch(`${API_BASE_URL}/items?search=${encodeURIComponent(searchText.trim())}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Search failed');
      setSearchResults(Array.isArray(result.data) ? result.data : []);
    } catch (error) {
      Alert.alert('Error', error.message || 'Could not search items.');
    } finally {
      setSearching(false);
    }
  }, [searchText]);

  const lookupByBarcode = useCallback(async (barcodeValue) => {
    const code = String(barcodeValue || '').trim();
    if (!code) return;

    setSearching(true);
    try {
      const response = await fetch(`${API_BASE_URL}/items?barcode=${encodeURIComponent(code)}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Lookup failed');

      const item = Array.isArray(result.data) ? result.data[0] : null;
      if (!item) {
        Alert.alert('Not found', `No item found for barcode: ${code}`);
        return;
      }

      setSelectedItem(item);
      setRate(String(item.last_purchase_rate ?? 0));
      setSearchText(item.name);
      setSearchResults([]);
    } catch (error) {
      Alert.alert('Error', error.message || 'Could not lookup barcode.');
    } finally {
      setSearching(false);
    }
  }, []);

  const openScanner = useCallback(async () => {
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        Alert.alert('Camera permission needed', 'Please allow camera permission to scan barcodes.');
        return;
      }
    }
    setHasScanned(false);
    setScannerVisible(true);
  }, [permission?.granted, requestPermission]);

  const onBarcodeScanned = useCallback(async ({ data }) => {
    if (hasScanned) return;
    setHasScanned(true);
    setScannerVisible(false);
    await lookupByBarcode(data);
  }, [hasScanned, lookupByBarcode]);

  const addLineToCart = useCallback(() => {
    if (!canAddLine) return;
    const q = Number(qty);
    const r = Number(rate);

    setCartLines((prev) => {
      const existingIndex = prev.findIndex((line) => line.item_id === selectedItem.id);
      if (existingIndex >= 0) {
        const next = [...prev];
        const existing = next[existingIndex];
        const mergedQty = existing.qty + q;
        next[existingIndex] = {
          ...existing,
          qty: mergedQty,
          rate: r,
          amount: mergedQty * r,
        };
        return next;
      }

      return [
        ...prev,
        {
          item_id: selectedItem.id,
          item_name: selectedItem.name,
          barcode: selectedItem.barcode,
          qty: q,
          rate: r,
          amount: q * r,
        },
      ];
    });

    setQty('1');
    setRate('0');
    setSelectedItem(null);
    setSearchText('');
    setSearchResults([]);
  }, [canAddLine, qty, rate, selectedItem]);

  const removeCartLine = useCallback((itemId) => {
    setCartLines((prev) => prev.filter((line) => line.item_id !== itemId));
  }, []);

  const submitGrn = useCallback(async () => {
    if (!canSubmit) return;
    setSaving(true);

    try {
      const response = await fetch(`${API_BASE_URL}/grn`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          party_id: selectedSupplier?.id,
          supplier_name: selectedSupplier?.name || null,
          grn_date: grnDate.trim(),
          note: note.trim() || null,
          lines: cartLines.map((line) => ({ item_id: line.item_id, qty: line.qty, rate: line.rate })),
        }),
      });

      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Failed to save GRN');

      Alert.alert('Saved', `GRN #${result.data.grn_no} created successfully.`);
      setSelectedSupplier(null);
      setNote('');
      setSelectedItem(null);
      setSearchText('');
      setSearchResults([]);
      setQty('1');
      setRate('0');
      setCartLines([]);
      await loadNextNumber();
    } catch (error) {
      Alert.alert('Error', error.message || 'Could not save GRN.');
    } finally {
      setSaving(false);
    }
  }, [canSubmit, cartLines, grnDate, loadNextNumber, note, selectedSupplier]);

  useEffect(() => {
    if (!grnNo) {
      loadNextNumber();
    }
  }, [grnNo, loadNextNumber]);
  useEffect(() => {
    loadSuppliers();
  }, [loadSuppliers]);

  const totalAmount = useMemo(() => cartLines.reduce((sum, line) => sum + line.amount, 0), [cartLines]);

  return (
    <View style={styles.screenWrap}>
      <Header title="GRN Entry" onBack={onBack} />
      <Text style={styles.apiText}>API: {API_BASE_URL}</Text>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>Header</Text>
          <TextInput value={grnNo} editable={false} placeholder="Auto GRN No" style={[styles.input, styles.readonlyInput]} />
          <Text style={styles.fieldLabel}>Select Supplier</Text>
          <TextInput value={supplierSearch} onChangeText={setSupplierSearch} placeholder="Search supplier by name/phone" style={styles.input} />
          {selectedSupplier ? <Text style={styles.meta}>Selected Supplier: {selectedSupplier.name}</Text> : null}
          {suppliers.length === 0 ? (
            <Text style={styles.meta}>No suppliers found. Add from Parties screen.</Text>
          ) : (
            suppliers.map((party, index) => (
              <TouchableOpacity
                key={party.id}
                style={[
                  styles.searchItem,
                  selectedSupplier?.id === party.id && styles.selectedItemBox,
                  index % 2 === 0 ? styles.gridRowEven : styles.gridRowOdd,
                ]}
                onPress={() => setSelectedSupplier(party)}
              >
                <Text style={styles.searchItemTitle}>{party.name}</Text>
                <Text style={styles.meta}>Phone: {party.phone || '-'}</Text>
              </TouchableOpacity>
            ))
          )}
          <TextInput value={grnDate} onChangeText={setGrnDate} placeholder="GRN date (YYYY-MM-DD)" style={styles.input} />
          <TextInput value={note} onChangeText={setNote} placeholder="Note" style={styles.input} />

          <Text style={styles.sectionTitle}>Add Item To Cart</Text>
          <View style={styles.row}>
            <TouchableOpacity style={styles.secondaryButton} onPress={openScanner}>
              <Text style={styles.secondaryButtonText}>Scan Barcode</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.secondaryButton} onPress={searchItems}>
              <Text style={styles.secondaryButtonText}>{searching ? 'Searching...' : 'Search Item'}</Text>
            </TouchableOpacity>
          </View>

          <TextInput value={searchText} onChangeText={setSearchText} placeholder="Search by name or barcode" style={styles.input} />

          {searchResults.map((item, index) => (
            <TouchableOpacity
              key={item.id}
              style={[
                styles.searchItem,
                index % 2 === 0 ? styles.gridRowEven : styles.gridRowOdd,
              ]}
              onPress={() => { setSelectedItem(item); setRate(String(item.last_purchase_rate ?? 0)); setSearchResults([]); setSearchText(item.name); }}
            >
              <Text style={styles.searchItemTitle}>{item.name}</Text>
              <Text style={styles.meta}>ID {item.id} | Barcode: {item.barcode || '-'} | Last GRN Rate: {item.last_purchase_rate ?? 0}</Text>
            </TouchableOpacity>
          ))}

          {selectedItem && (
            <View style={styles.selectedItemBox}>
              <Text style={styles.sectionTitle}>Selected: {selectedItem.name}</Text>
              <Text style={styles.meta}>ID {selectedItem.id} | Barcode: {selectedItem.barcode || '-'}</Text>
            </View>
          )}

          <Text style={styles.fieldLabel}>Qty</Text>
          <TextInput value={qty} onChangeText={setQty} placeholder="Enter quantity" keyboardType="numeric" style={styles.input} />
          <Text style={styles.fieldLabel}>Rate</Text>
          <TextInput value={rate} onChangeText={setRate} placeholder="Enter rate" keyboardType="numeric" style={styles.input} />

          <TouchableOpacity style={[styles.primaryButton, !canAddLine && styles.buttonDisabled]} onPress={addLineToCart} disabled={!canAddLine}>
            <Text style={styles.primaryButtonText}>Add To Cart</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>Cart</Text>
          {cartLines.length === 0 ? (
            <Text style={styles.empty}>No items in cart.</Text>
          ) : (
            cartLines.map((line, index) => (
              <View
                key={line.item_id}
                style={[
                  styles.cartRow,
                  index % 2 === 0 ? styles.gridRowEven : styles.gridRowOdd,
                ]}
              >
                <View style={styles.cartInfo}>
                  <Text style={styles.itemName}>{line.item_name}</Text>
                  <Text style={styles.meta}>Qty {line.qty} x Rate {line.rate} = {line.amount}</Text>
                </View>
                <TouchableOpacity style={styles.deleteButton} onPress={() => removeCartLine(line.item_id)}>
                  <Text style={styles.deleteButtonText}>Remove</Text>
                </TouchableOpacity>
              </View>
            ))
          )}

          <Text style={styles.totalText}>Total: {totalAmount}</Text>
          <TouchableOpacity style={[styles.primaryButton, !canSubmit && styles.buttonDisabled]} onPress={submitGrn} disabled={!canSubmit}>
            <Text style={styles.primaryButtonText}>{saving ? 'Saving...' : 'Save GRN'}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <Modal visible={scannerVisible} animationType="slide">
        <SafeAreaView style={styles.scannerContainer}>
          <Text style={styles.scannerTitle}>Scan Barcode</Text>
          <View style={styles.cameraWrap}>
            <CameraView
              style={styles.camera}
              barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'qr'] }}
              onBarcodeScanned={onBarcodeScanned}
            />
          </View>
          <TouchableOpacity style={styles.secondaryButton} onPress={() => setScannerVisible(false)}>
            <Text style={styles.secondaryButtonText}>Close Scanner</Text>
          </TouchableOpacity>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

function SalesScreen({ onBack }) {
  const [saving, setSaving] = useState(false);
  const [billNo, setBillNo] = useState('');
  const [customers, setCustomers] = useState([]);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [customerSearch, setCustomerSearch] = useState('');
  const [saleDate, setSaleDate] = useState(new Date().toISOString().slice(0, 10));
  const [paymentMode, setPaymentMode] = useState('CASH');
  const [note, setNote] = useState('');
  const [selectedItem, setSelectedItem] = useState(null);
  const [qty, setQty] = useState('1');
  const [rate, setRate] = useState('0');
  const [cartLines, setCartLines] = useState([]);
  const [searchText, setSearchText] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const [scannerVisible, setScannerVisible] = useState(false);
  const [hasScanned, setHasScanned] = useState(false);
  const canAddLine = useMemo(() => selectedItem && Number(qty) > 0 && Number(rate) >= 0, [selectedItem, qty, rate]);
  const canSubmit = useMemo(() => saleDate.trim() && cartLines.length > 0 && !saving, [saleDate, cartLines.length, saving]);

  const loadNextNumber = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/sales/next-number`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Failed to load bill number');
      setBillNo(result.data.next_bill_no);
    } catch (_error) {
      setBillNo('');
    }
  }, []);

  const loadCustomers = useCallback(async () => {
    try {
      const q = customerSearch.trim();
      const response = await fetch(`${API_BASE_URL}/parties?type=CUSTOMER${q ? `&search=${encodeURIComponent(q)}` : ''}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Failed to load customers');
      setCustomers(Array.isArray(result.data) ? result.data : []);
    } catch (_error) {
      setCustomers([]);
    }
  }, [customerSearch]);

  const searchItems = useCallback(async () => {
    if (!searchText.trim()) return setSearchResults([]);
    setSearching(true);
    try {
      const response = await fetch(`${API_BASE_URL}/items?search=${encodeURIComponent(searchText.trim())}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Search failed');
      setSearchResults(Array.isArray(result.data) ? result.data : []);
    } catch (error) {
      Alert.alert('Error', error.message || 'Could not search items.');
    } finally {
      setSearching(false);
    }
  }, [searchText]);

  const lookupByBarcode = useCallback(async (barcodeValue) => {
    const code = String(barcodeValue || '').trim();
    if (!code) return;
    setSearching(true);
    try {
      const response = await fetch(`${API_BASE_URL}/items?barcode=${encodeURIComponent(code)}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Lookup failed');
      const item = Array.isArray(result.data) ? result.data[0] : null;
      if (!item) return Alert.alert('Not found', `No item found for barcode: ${code}`);
      setSelectedItem(item);
      setRate(String(item.sales_price ?? 0));
      setSearchText(item.name);
      setSearchResults([]);
    } catch (error) {
      Alert.alert('Error', error.message || 'Could not lookup barcode.');
    } finally {
      setSearching(false);
    }
  }, []);

  const openScanner = useCallback(async () => {
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) return Alert.alert('Camera permission needed', 'Please allow camera permission to scan barcodes.');
    }
    setHasScanned(false);
    setScannerVisible(true);
  }, [permission?.granted, requestPermission]);

  const onBarcodeScanned = useCallback(async ({ data }) => {
    if (hasScanned) return;
    setHasScanned(true);
    setScannerVisible(false);
    await lookupByBarcode(data);
  }, [hasScanned, lookupByBarcode]);

  const addLineToCart = useCallback(() => {
    if (!canAddLine) return;
    const q = Number(qty);
    const r = Number(rate);
    if (q > Number(selectedItem.current_stock)) {
      return Alert.alert('Stock low', `Available stock is ${selectedItem.current_stock}`);
    }
    setCartLines((prev) => {
      const i = prev.findIndex((l) => l.item_id === selectedItem.id);
      if (i >= 0) {
        const next = [...prev];
        const mergedQty = next[i].qty + q;
        if (mergedQty > Number(selectedItem.current_stock)) {
          Alert.alert('Stock low', `Available stock is ${selectedItem.current_stock}`);
          return prev;
        }
        next[i] = { ...next[i], qty: mergedQty, rate: r, amount: mergedQty * r };
        return next;
      }
      return [...prev, { item_id: selectedItem.id, item_name: selectedItem.name, qty: q, rate: r, amount: q * r }];
    });
    setQty('1'); setRate('0'); setSelectedItem(null); setSearchText(''); setSearchResults([]);
  }, [canAddLine, qty, rate, selectedItem]);

  const submitSale = useCallback(async () => {
    if (!canSubmit) return;
    setSaving(true);
    try {
      const response = await fetch(`${API_BASE_URL}/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          party_id: selectedCustomer?.id || null,
          sale_date: saleDate.trim(),
          payment_mode: paymentMode,
          note: note.trim() || null,
          lines: cartLines.map((line) => ({ item_id: line.item_id, qty: line.qty, rate: line.rate })),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Failed to save sale');
      Alert.alert('Saved', `Bill #${result.data.bill_no} created successfully.`);
      setPaymentMode('CASH'); setSelectedCustomer(null); setNote(''); setSelectedItem(null); setSearchText(''); setSearchResults([]);
      setQty('1'); setRate('0'); setCartLines([]); await loadNextNumber();
    } catch (error) {
      Alert.alert('Error', error.message || 'Could not save sale.');
    } finally { setSaving(false); }
  }, [canSubmit, cartLines, loadNextNumber, note, paymentMode, saleDate, selectedCustomer]);

  useEffect(() => { if (!billNo) loadNextNumber(); }, [billNo, loadNextNumber]);
  useEffect(() => { loadCustomers(); }, [loadCustomers]);
  const totalAmount = useMemo(() => cartLines.reduce((sum, line) => sum + line.amount, 0), [cartLines]);

  return (
    <View style={styles.screenWrap}>
      <Header title="Sales Entry" onBack={onBack} />
      <Text style={styles.apiText}>API: {API_BASE_URL}</Text>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>Header</Text>
          <TextInput value={billNo} editable={false} placeholder="Auto Bill No" style={[styles.input, styles.readonlyInput]} />
          <Text style={styles.fieldLabel}>Customer (optional for CASH)</Text>
          <TextInput value={customerSearch} onChangeText={setCustomerSearch} placeholder="Search customer by name/phone" style={styles.input} />
          {selectedCustomer ? <Text style={styles.meta}>Selected Customer: {selectedCustomer.name}</Text> : null}
          <TouchableOpacity style={[styles.searchItem, styles.gridRowEven]} onPress={() => { setSelectedCustomer(null); setPaymentMode('CASH'); }}>
            <Text style={styles.searchItemTitle}>CASH SALE</Text>
            <Text style={styles.meta}>No customer selected</Text>
          </TouchableOpacity>
          {customers.map((party, index) => (
            <TouchableOpacity
              key={party.id}
              style={[
                styles.searchItem,
                selectedCustomer?.id === party.id && styles.selectedItemBox,
                index % 2 === 0 ? styles.gridRowEven : styles.gridRowOdd,
              ]}
              onPress={() => setSelectedCustomer(party)}
            >
              <Text style={styles.searchItemTitle}>{party.name}</Text>
              <Text style={styles.meta}>Phone: {party.phone || '-'}</Text>
            </TouchableOpacity>
          ))}
          <TextInput value={saleDate} onChangeText={setSaleDate} placeholder="Sale date (YYYY-MM-DD)" style={styles.input} />
          <TextInput value={paymentMode} onChangeText={setPaymentMode} placeholder="Payment mode: CASH/CARD/MOBILE/CREDIT" style={styles.input} />
          <TextInput value={note} onChangeText={setNote} placeholder="Note" style={styles.input} />
          <Text style={styles.sectionTitle}>Add Item To Cart</Text>
          <View style={styles.row}>
            <TouchableOpacity style={styles.secondaryButton} onPress={openScanner}><Text style={styles.secondaryButtonText}>Scan Barcode</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondaryButton} onPress={searchItems}><Text style={styles.secondaryButtonText}>{searching ? 'Searching...' : 'Search Item'}</Text></TouchableOpacity>
          </View>
          <TextInput value={searchText} onChangeText={setSearchText} placeholder="Search by name or barcode" style={styles.input} />
          {searchResults.map((item, index) => (
            <TouchableOpacity
              key={item.id}
              style={[
                styles.searchItem,
                index % 2 === 0 ? styles.gridRowEven : styles.gridRowOdd,
              ]}
              onPress={() => { setSelectedItem(item); setRate(String(item.sales_price ?? 0)); setSearchResults([]); setSearchText(item.name); }}
            >
              <Text style={styles.searchItemTitle}>{item.name}</Text>
              <Text style={styles.meta}>ID {item.id} | Stock {item.current_stock} | Barcode: {item.barcode || '-'} | Price: {item.sales_price ?? 0}</Text>
            </TouchableOpacity>
          ))}
          {selectedItem && <View style={styles.selectedItemBox}><Text style={styles.sectionTitle}>Selected: {selectedItem.name}</Text><Text style={styles.meta}>Stock {selectedItem.current_stock}</Text></View>}
          <Text style={styles.fieldLabel}>Qty</Text>
          <TextInput value={qty} onChangeText={setQty} placeholder="Enter quantity" keyboardType="numeric" style={styles.input} />
          <Text style={styles.fieldLabel}>Rate</Text>
          <TextInput value={rate} onChangeText={setRate} placeholder="Enter rate" keyboardType="numeric" style={styles.input} />
          <TouchableOpacity style={[styles.primaryButton, !canAddLine && styles.buttonDisabled]} onPress={addLineToCart} disabled={!canAddLine}><Text style={styles.primaryButtonText}>Add To Cart</Text></TouchableOpacity>
        </View>
        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>Cart</Text>
          {cartLines.length === 0 ? <Text style={styles.empty}>No items in cart.</Text> : cartLines.map((line, index) => (
            <View
              key={line.item_id}
              style={[
                styles.cartRow,
                index % 2 === 0 ? styles.gridRowEven : styles.gridRowOdd,
              ]}
            >
              <View style={styles.cartInfo}><Text style={styles.itemName}>{line.item_name}</Text><Text style={styles.meta}>Qty {line.qty} x Rate {line.rate} = {line.amount}</Text></View>
              <TouchableOpacity style={styles.deleteButton} onPress={() => setCartLines((prev) => prev.filter((x) => x.item_id !== line.item_id))}><Text style={styles.deleteButtonText}>Remove</Text></TouchableOpacity>
            </View>
          ))}
          <Text style={styles.totalText}>Total: {totalAmount}</Text>
          <TouchableOpacity style={[styles.primaryButton, !canSubmit && styles.buttonDisabled]} onPress={submitSale} disabled={!canSubmit}><Text style={styles.primaryButtonText}>{saving ? 'Saving...' : 'Save Sale'}</Text></TouchableOpacity>
        </View>
      </ScrollView>
      <Modal visible={scannerVisible} animationType="slide">
        <SafeAreaView style={styles.scannerContainer}>
          <Text style={styles.scannerTitle}>Scan Barcode</Text>
          <View style={styles.cameraWrap}><CameraView style={styles.camera} barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'qr'] }} onBarcodeScanned={onBarcodeScanned} /></View>
          <TouchableOpacity style={styles.secondaryButton} onPress={() => setScannerVisible(false)}><Text style={styles.secondaryButtonText}>Close Scanner</Text></TouchableOpacity>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

function Header({ title, onBack }) {
  return (
    <View style={styles.headerRow}>
      <TouchableOpacity style={styles.backButton} onPress={onBack}>
        <Text style={styles.backText}>Back</Text>
      </TouchableOpacity>
      <Text style={styles.title}>{title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  appSplash: { flex: 1, width: '100%', height: '100%' },
  container: { flex: 1, backgroundColor: '#f5f7ff' },
  screenWrap: { flex: 1, paddingHorizontal: 16, paddingTop: 16 },
  homeWrap: { flex: 1, paddingHorizontal: 16, paddingTop: 24 },
  navRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  navButton: {
    flex: 1,
    backgroundColor: '#ffffff',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#d4dcff',
    paddingVertical: 14,
    alignItems: 'center',
  },
  navButtonTitle: { fontSize: 15, fontWeight: '700', color: '#1f2a66' },
  tileRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  tileCard: { flex: 1, borderRadius: 12, padding: 12, borderWidth: 1 },
  tileCardSales: { backgroundColor: '#eef7ff', borderColor: '#b8ddff' },
  tileCardPurchase: { backgroundColor: '#eefcf5', borderColor: '#b7ebcf' },
  tileLabel: { color: '#38537a', fontSize: 12, marginBottom: 6 },
  tileValue: { color: '#1f2a66', fontSize: 22, fontWeight: '700' },
  tileMeta: { color: '#4f5d82', marginTop: 4, fontSize: 12 },
  refreshSummaryBtn: { alignSelf: 'flex-start', backgroundColor: '#dde9ff', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, marginBottom: 6 },
  refreshSummaryText: { color: '#2d4b9c', fontWeight: '600', fontSize: 12 },
  lowStockWrap: { backgroundColor: '#ffffff', borderRadius: 12, borderWidth: 1, borderColor: '#d4dcff', padding: 12, marginBottom: 10 },
  lowStockRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderColor: '#dbe4ff', borderRadius: 8, padding: 10, marginTop: 8 },
  lowStockLeft: { flex: 1, paddingRight: 8 },
  lowStockRight: { minWidth: 70, alignItems: 'flex-end' },
  lowStockName: { fontWeight: '700', color: '#1f2a66' },
  lowStockQtyLabel: { fontSize: 11, color: '#4f5d82' },
  lowStockQtyValue: { fontSize: 18, fontWeight: '700', color: '#b45309' },
  pagerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  pageBtn: { backgroundColor: '#dde9ff', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8 },
  pageBtnText: { color: '#2d4b9c', fontWeight: '600', fontSize: 12 },
  pageInfo: { color: '#4f5d82', fontSize: 12, fontWeight: '600' },
  pdfBtn: { marginTop: 10, backgroundColor: '#d9f2ff', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8, alignItems: 'center' },
  pdfBtnText: { color: '#1d4ed8', fontWeight: '700', fontSize: 12 },
  title: { fontSize: 26, fontWeight: '700', color: '#1f2a66' },
  subtitle: { marginTop: 6, marginBottom: 12, color: '#4f5d82', fontSize: 13 },
  apiText: { marginTop: 6, marginBottom: 10, color: '#5c6991', fontSize: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  backButton: { backgroundColor: '#e5eefc', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8 },
  backText: { color: '#2d4b9c', fontWeight: '600' },
  scrollContent: { paddingBottom: 30 },
  formCard: { backgroundColor: '#ffffff', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#d4dcff', marginBottom: 12 },
  sectionTitle: { marginBottom: 8, marginTop: 2, fontWeight: '700', color: '#1f2a66' },
  fieldLabel: { color: '#2b3e76', fontSize: 12, fontWeight: '600', marginBottom: 6, marginTop: 2 },
  input: { borderWidth: 1, borderColor: '#c7d5ff', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 10, marginBottom: 10, backgroundColor: '#f7f9ff' },
  readonlyInput: { backgroundColor: '#e8edff' },
  row: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  primaryButton: { flex: 1, backgroundColor: '#2d4b9c', borderRadius: 8, paddingVertical: 12, alignItems: 'center' },
  secondaryButton: { flex: 1, backgroundColor: '#e4eefc', borderRadius: 8, paddingVertical: 12, alignItems: 'center' },
  primaryButtonText: { color: '#ffffff', fontWeight: '600' },
  secondaryButtonText: { color: '#2d4b9c', fontWeight: '600' },
  scanButton: { backgroundColor: '#e7ecff', borderRadius: 8, paddingVertical: 10, alignItems: 'center', marginBottom: 10 },
  scanButtonText: { color: '#1d4ed8', fontWeight: '600' },
  buttonDisabled: { opacity: 0.6 },
  list: { paddingTop: 12, gap: 8 },
  itemCard: { borderRadius: 10, padding: 12, borderWidth: 1, borderColor: '#dbe4ff' },
  itemName: { fontWeight: '700', fontSize: 16, color: '#1f2a66' },
  meta: { marginTop: 3, color: '#4f5d82' },
  empty: { textAlign: 'center', color: '#5c6991', marginTop: 16 },
  scannerContainer: { flex: 1, backgroundColor: '#f5f8ff', paddingHorizontal: 16, paddingTop: 16 },
  scannerTitle: { fontSize: 22, fontWeight: '700', color: '#1f2a66', marginBottom: 8 },
  cameraWrap: { flex: 1, overflow: 'hidden', borderRadius: 12, borderWidth: 1, borderColor: '#bfd0ff', marginBottom: 12 },
  camera: { flex: 1 },
  searchItem: { borderWidth: 1, borderColor: '#dbe4ff', borderRadius: 8, padding: 10, marginBottom: 8 },
  searchItemTitle: { fontWeight: '700', color: '#1f2a66' },
  selectedItemBox: { borderWidth: 1, borderColor: '#bbcafc', backgroundColor: '#edf2ff', borderRadius: 8, padding: 10, marginBottom: 10 },
  cartRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderColor: '#dbe4ff', borderRadius: 8, padding: 10, marginBottom: 8 },
  cartInfo: { flex: 1, paddingRight: 8 },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  iconEditBtn: { backgroundColor: '#e7ecff', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 6 },
  iconDeleteBtn: { backgroundColor: '#fee2e2', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 6 },
  iconBtnText: { color: '#2d4b9c', fontWeight: '600' },
  iconDeleteText: { color: '#b91c1c', fontWeight: '600' },
  deleteButton: { backgroundColor: '#fee2e2', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 6 },
  deleteButtonText: { color: '#b91c1c', fontWeight: '600' },
  totalText: { fontWeight: '700', color: '#1f2a66', marginBottom: 10, marginTop: 4 },
  gridRowEven: { backgroundColor: '#f8faff' },
  gridRowOdd: { backgroundColor: '#eef3ff' },
});
