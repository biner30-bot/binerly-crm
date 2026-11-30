// Emlak Bilgi Bankası hazır rehberleri. Veritabanına basılmaz, kodda durur:
// harç/kira artışı gibi mevzuat değişince tek yerden güncellenir. Danışman
// isterse "Notlarıma kopyala" ile kendi düzenlenebilir notuna çevirir.
// Her yıl değişen TUTARLAR (döner sermaye, vergi istisnası vb.) bilerek
// rakamla yazılmadı - eskiyen rakam danışmanı yanlış bilgilendirir.
// audience "musteri": "siz" diliyle yazılır, kopyalanıp müşteriye gönderilebilir.

export const GUIDES_UPDATED = "Kasım 2026";

export const GUIDE_CATEGORIES = [
  { id: "alim_satim", label: "Alıcı & satıcı", audience: "musteri" },
  { id: "kiralama", label: "Kiralama", audience: "musteri" },
  { id: "saha", label: "Saha rehberi", audience: "danisman" },
  { id: "binerly", label: "Binerly kullanımı", audience: "danisman" },
];

export const EMLAK_GUIDES = [
  // Alıcı & satıcı
  {
    id: "tapu-devri",
    category: "alim_satim",
    title: "Tapu devri nasıl yapılır, ne gerekir?",
    body: `Satış, tapu müdürlüğünde resmi senetle yapılır. Tapuda yapılmayan satış (noter dışı yazılı sözleşme, senet vb.) mülkiyeti geçirmez.

Adımlar:
- Başvuru Web Tapu (webtapu.tkgm.gov.tr) üzerinden ya da tapu müdürlüğünden yapılır, size bir randevu verilir.
- Tapu harcı ve döner sermaye bedeli randevudan önce ödenir.
- Randevu günü alıcı ve satıcı (ya da vekilleri) kimlikleriyle gelir, senet okunur ve imzalanır.

Gerekli belgeler:
- Alıcı ve satıcının kimlik kartları
- Geçerli DASK (zorunlu deprem sigortası) poliçesi
- Vekil işlem yapacaksa noterden vekaletname
- Kredi kullanılıyorsa bankanın ipotek işlemleri (banka yürütür)

Satış bedelini tapuda gerçek değeriyle beyan edin. Düşük beyan vergi cezasına ve satıcı için ileride vergi sorununa yol açabilir.`,
  },
  {
    id: "satis-masraflari",
    category: "alim_satim",
    title: "Tapu harcı ve satış masrafları kime ait?",
    body: `- Tapu harcı: satış bedelinin %4'ü. Kanuna göre alıcı %2, satıcı %2 öder. Taraflar farklı bir paylaşımda anlaşabilir; bunu baştan yazılı netleştirin.
- Tapuda beyan edilen bedel, belediyedeki emlak vergi değerinin altında olamaz.
- Döner sermaye bedeli: her yıl belirlenen sabit bir tutardır, genelde alıcı öder.
- Emlak hizmet bedeli: yönetmelikteki üst sınır alıcı ve satıcıdan ayrı ayrı satış bedelinin %2'si + KDV'dir.
- Emlak vergisi: o yılın vergisi 1 Ocak'taki malike, yani satıcıya aittir.
- Kredi kullanılıyorsa ekspertiz ücreti ve kredi masrafları alıcıya aittir.
- Müteahhitten alınan yeni konutun satışı KDV'ye tabidir; kişiden kişiye ikinci el satışta KDV yoktur.

Güncel tutarları işlem öncesi birlikte hesaplayalım.`,
  },
  {
    id: "kapora",
    category: "alim_satim",
    title: "Kapora verirken nelere dikkat etmeli?",
    body: `- Kaporayı mutlaka yazılı bir belgeyle verin: taraflar, mülk (adres, ada/parsel), satış bedeli, tapu için son tarih ve kaporanın satış bedelinden düşüleceği yazsın.
- Kanuna göre kapora, aksi yazılmadıkça "bağlanma parasıdır": anlaşmanın yapıldığını gösterir ve satış bedelinden düşülür (TBK m.177).
- "Vazgeçen kaporayı kaybeder, kaporayı alan iki katını öder" kuralı ancak belgede açıkça "cayma parası" olarak kararlaştırılırsa uygulanır (TBK m.178).
- Taşınmaz satışı tapuda yapılmadıkça geçerli olmadığından kapora anlaşmazlıkları mahkemeye taşınabiliyor. Tutarı makul tutun, ödemeyi banka üzerinden açıklamalı yapın.
- Kapora öncesi tapu kaydını (ipotek, haciz, şerh) kontrol ettirin.`,
  },
  {
    id: "konut-kredisi",
    category: "alim_satim",
    title: "Konut kredisiyle alım nasıl işler?",
    body: `- Önce bankadan ön onay alın: gelirinize göre çekebileceğiniz tutar netleşir, pazarlıkta elinizi güçlendirir.
- Banka mülke ekspertiz yaptırır. Kredi tutarı ekspertiz değeri üzerinden hesaplanır ve bu değer satış bedelinden düşük çıkabilir; aradaki fark peşinat olarak gerekir.
- Kredilendirme oranı (değerin ne kadarının kredi olacağı) yasal düzenlemelere ve konutun değerine göre değişir; bankanıza güncel oranı sorun.
- Yapı kullanma izni (iskan) olmayan ya da tapusu kat irtifaklı mülklerde kredi çıkmayabilir; teklif vermeden önce bankaya sorun.
- Tapu günü banka ipotek koyar; satıcıya ödeme genelde tapu sırasında bankadan yapılır.`,
  },
  {
    id: "deger-artis-vergisi",
    category: "alim_satim",
    title: "5 yıl dolmadan satışta vergi çıkar mı?",
    body: `- Alış tarihinden itibaren 5 yıl dolmadan satılan konutun kazancı (değer artış kazancı) gelir vergisine tabidir. 5 yıl dolduktan sonraki satışta bu vergi yoktur.
- Kazanç = satış bedeli - (alış bedeli + alış masrafları). Yİ-ÜFE artışı %10 ve üzerindeyse alış bedeli enflasyonla güncellenir.
- Her yıl belirlenen bir istisna tutarı vardır; bunun altındaki kazanç vergilendirilmez.
- Beyan, satışın yapıldığı yılı izleyen Mart ayında yıllık gelir vergisi beyannamesiyle yapılır.
- Miras yoluyla edinilen mülkün satışında bu vergi yoktur.

Kesin hesap için mali müşavirinize danışın.`,
  },
  {
    id: "satisa-hazirlik",
    category: "alim_satim",
    title: "Evinizi satışa çıkarmadan önce",
    body: `- Tapu bilgileri: ada, parsel, bağımsız bölüm numarası (tapu fotokopisi yeterli).
- Yetki sözleşmesi: danışmanınızla yazılı yetki sözleşmesi imzalanır; süre, hizmet bedeli ve mülk bilgileri yazar.
- Borç kontrolü: aidat, emlak vergisi, faturalar. Satışta sorun çıkarmasın.
- İpotek varsa: ipotekli mülk de satılabilir, kredi kapatma ve ipotek kaldırma tapu günüyle planlanır.
- Fotoğraf öncesi hazırlık: ışık açık, eşyalar toplu, küçük tamiratlar yapılmış bir ev daha hızlı ve daha iyi fiyata satılır.
- Fiyat: bölgedeki benzer ilanlara ve gerçekleşen satışlara göre belirlenir; size piyasa değeri raporu hazırlarız.`,
  },

  // Kiralama
  {
    id: "kira-artisi",
    category: "kiralama",
    title: "Kira artışı en fazla ne kadar olabilir?",
    body: `- Konut ve çatılı işyerlerinde yenilenen kira yılındaki artış, bir önceki kira yılının 12 aylık TÜFE ortalamasını geçemez (TBK m.344).
- Konutlarda geçici olarak uygulanan %25 sınırı Temmuz 2024'te sona erdi.
- Sözleşmede daha düşük bir oran yazıyorsa o uygulanır.
- Güncel oran TÜİK'in her ay açıkladığı "12 aylık ortalama TÜFE" değeridir; artış, sözleşmenin yenilendiği aydan önceki ayın verisiyle hesaplanır.
- Kira ilişkisi 5 yılı doldurduktan sonra kiraya veren, emsal kiralara göre mahkemeden kira tespiti isteyebilir.`,
  },
  {
    id: "depozito",
    category: "kiralama",
    title: "Depozito (güvence bedeli) ne kadar olur, nasıl iade edilir?",
    body: `- Konut ve çatılı işyerinde depozito en fazla 3 aylık kira bedeli olabilir (TBK m.342).
- Kanuna göre nakit depozito kiracı adına bankada vadeli hesaba yatırılır; banka parayı iki tarafın onayı ya da mahkeme/icra kararı olmadan vermez. Sözleşme bitiminden sonra 3 ay içinde kiraya veren dava veya takip başlatmazsa banka, kiracının istemiyle iade eder.
- Uygulamada depozito çoğunlukla ev sahibine ödenir; bu durumda dekont ve yazılı makbuz saklayın.
- Teslimde fotoğraflı teslim tutanağı, sayaç endeksleri ve demirbaş listesi hazırlayın. Çıkışta aynı listeyle karşılaştırılır; olağan kullanım yıpranması kesinti sebebi değildir.`,
  },
  {
    id: "aidat-demirbas",
    category: "kiralama",
    title: "Aidat, demirbaş ve tamir masrafları kime ait?",
    body: `Sözleşmede farklı bir paylaşım yazılmadıkça:
- Kiracı: aylık aidat ve işletme giderleri (temizlik, ısınma, aydınlatma, kapıcı, ortak alan elektriği) ile kullanımdan doğan küçük bakım ve onarımlar (TBK m.317, m.341).
- Ev sahibi: demirbaş ve esaslı onarım giderleri (asansör yenileme, çatı, dış cephe, kombi değişimi gibi), mülkün vergisi ve zorunlu sigortası (TBK m.301-302).

Sözleşmede kimin neyi ödeyeceğini açıkça yazmak, sonradan çıkacak tartışmaların çoğunu önler.`,
  },
  {
    id: "kira-sozlesmesi",
    category: "kiralama",
    title: "Kira sözleşmesinde nelere dikkat etmeli?",
    body: `Sözleşmede olması gerekenler:
- Taraflar, mülkün açık adresi, kira bedeli, ödeme günü ve hesap bilgisi
- Artış maddesi, depozito tutarı, sözleşme süresi
- Eşyalıysa eşya ve demirbaş listesi, evcil hayvan ve alt kiralama kuralları

Dikkat:
- Kirayı banka ya da PTT üzerinden, açıklamalı ödeyin (konut kirasında belirli tutarın üzeri için zaten zorunludur).
- Tahliye taahhüdü ancak ev teslim edildikten SONRA yazılı verilirse geçerlidir. Sözleşmeyle aynı gün imzalatılan taahhüt geçersiz sayılabilir (TBK m.352).
- Teslimde fotoğraflı tutanak hazırlayın.`,
  },
  {
    id: "tahliye",
    category: "kiralama",
    title: "Ev sahibi kiracıyı ne zaman çıkarabilir?",
    body: `- Belirli süreli konut sözleşmesinin süresi bitince kiracı çıkmazsa sözleşme aynı koşullarla 1 yıl uzar. Ev sahibi sadece "süre doldu" diye çıkaramaz (TBK m.347).
- 10 yıllık uzama süresi dolduktan sonra ev sahibi, her uzama yılının bitiminden en az 3 ay önce bildirerek gerekçesiz sona erdirebilir.
- Diğer tahliye sebepleri: ev sahibinin kendisi ya da yakınlarının konut ihtiyacı, yeniden inşa veya esaslı onarım, mülkü yeni alanın ihtiyacı (TBK m.350-351), bir kira yılında iki haklı ihtar ve geçerli yazılı tahliye taahhüdü (TBK m.352).
- Kira ödenmezse: yazılı ihtarla en az 30 gün süre verilir, ödenmezse sözleşme feshedilip tahliye istenebilir (TBK m.315).`,
  },

  // Saha rehberi (danışman)
  {
    id: "ilk-gorusme",
    category: "saha",
    title: "İlk alıcı görüşmesinde sorulacaklar",
    body: `- Ne arıyor: satılık/kiralık, bölgeler (öncelik sırasıyla), oda sayısı, m², kat tercihi, olmazsa olmazlar (asansör, otopark, site).
- Bütçe ve ödeme: nakit mi, kredi mi? Kredideyse ön onay var mı? Mevcut evini satması gerekiyor mu (zincir)?
- Aciliyet: ne zamana taşınmak istiyor, neden taşınıyor?
- Karar vericiler: eşi/ailesi kim, gösterime kim gelmeli?
- Başka emlakçılarla da çalışıyor mu?

Binerly'de bunları müşteri kartındaki "Ne arıyor?" alanına girin. Uyan portföy eşleşmesi, "Size uygun evler" ve arama listesi bu bilgiyle çalışır.`,
  },
  {
    id: "yer-gosterme",
    category: "saha",
    title: "Yer gösterme belgesi neden önemli?",
    body: `- Yönetmelik gereği gösterimden önce imzalatılır. Müşteri ileride mülkü aracısız alır ya da kiralarsa hizmet bedeli talebinizin dayanağıdır.
- Islak imza alın. Binerly'deki ön onay linki gösterimin yapıldığını kayda geçirir ama tek başına yazılı şekil şartını karşılamaz (TBK m.520).
- Belgede olması gerekenler: müşteri kimlik bilgileri, gösterilen mülk(ler), tarih, hizmet bedeli oranı, yetki belgesi numaranız.
- Foto/video ile yapılan elektronik gösterimi de kaydedin.
- İmzalı belgenin taramasını Portföy > Gösterimler'de ilgili gösterime yükleyin.`,
  },
  {
    id: "yetki-alma",
    category: "saha",
    title: "Yetki sözleşmesi alırken konuşma akışı",
    body: `1. Önce dinleyin: neden satıyor, ne zamana, hangi fiyatı bekliyor?
2. Veriyi gösterin: Piyasa Analizi raporu, bölgedeki benzer ilanlar, ilanda kalma süreleri.
3. Pazarlama planını anlatın: profesyonel fotoğraf, ilan siteleri, ofis paylaşımı, vitrin ve haftalık mal sahibi raporu.
4. Tek yetkinin faydası: tek muhatap, fiyat tutarlılığı (aynı ev farklı fiyatlarla görünmez), düzenli rapor.
5. Süre: 3-6 ay önerin. Binerly bitimden 15 gün önce (otomatik uzayanda 22 gün) yenileme görevi açar.

Sözleşme yazılı ve imzalı olmalı; hizmet bedeli, süre ve mülk bilgileri yazmalı.`,
  },
  {
    id: "fiyat-itirazi",
    category: "saha",
    title: "Mal sahibinin fiyat itirazına cevap",
    body: `"Benim evim daha çok eder" itirazında kişisel görüş yerine veri konuşun:
- Bölgedeki rakip ilanlar ve m² fiyatları (Piyasa Analizi)
- İlanların yayında kalma süreleri, fiyat düşüren ilanlar
- Kendi ilanınızın gösterim sayısı ve alıcı ilgisi (haftalık mal sahibi raporu)
- Gelen teklifler (Teklifler bölümü - tutarları telefonda paylaşın)

Kural: 30 gün gösterim yoksa ya da gösterimler olup ilgi düşükse fiyatı gözden geçirme konuşmasını yapın. Mal sahibi raporu bu durumda bunu kendisi önerir.`,
  },
  {
    id: "teklif-pazarlik",
    category: "saha",
    title: "Teklif sunma ve pazarlık",
    body: `- Alıcının teklifini aynı gün mal sahibine telefonla iletin, ardından WhatsApp'tan yazılı teyit edin.
- Teklifle birlikte alıcının gücünü söyleyin: peşin mi, kredi onaylı mı, tapu için ne zaman hazır.
- Karşı teklif gelince aynı gün alıcıya dönün; bekleyen teklif soğur.
- Anlaşma olunca: kapora belgesi, tapu tarihi ve kredi süreci planı.
- Binerly'de her teklifi Portföy > Teklifler'e kaydedin: "İlettim", "Karşı teklif", "Kabul" adımları arşivde kalır, bekleyenler Pano'daki arama listesine düşer.`,
  },
  {
    id: "paylasimli-islem",
    category: "saha",
    title: "Paylaşımlı işlem nasıl yürür?",
    body: `- Alıcının talebine uyan evi dışarıda (ofis arkadaşı, başka emlakçı, sahibinden) bulduğunuzda önce ilan sahibine paylaşıma açık olup olmadığını sorun. Binerly hazır mesaj taslağı verir.
- Hizmet bedeli: alıcı tarafı sizin, satıcı tarafı karşı emlakçının (genelde her taraf %2 + KDV).
- Karşı emlakçının adı, telefonu ve ilan numarası alıcıyla paylaşılmaz.
- Alıcıya yer gösterme belgesini siz imzalatın.
- Binerly: Müşteri kartı > Dışarıda bulunan evler. Paylaşım "açık" işaretlenmeden ev müşteriye gösterilmez.`,
  },

  // Binerly kullanımı (danışman)
  {
    id: "b-portfoy",
    category: "binerly",
    title: "Portföy eklemenin en hızlı yolu",
    body: `- Portföy > "İlandan aktar": Sahibinden ilan sayfasını tümüyle kopyalayıp yapıştırın. Başlık, fiyat, m², oda ve konum dolar.
- Mal sahibi kayıtlı değilse formdaki "+ Yeni mal sahibi" ile ad ve telefonu girin. Aynı telefon zaten kayıtlıysa mevcut müşteri seçilir.
- Kaydettikten sonra fotoğraf ve belge ekleyin. Kontrol listesi eksikleri gösterir.
- Yetki bitiş tarihini girerseniz yenileme görevi otomatik açılır.`,
  },
  {
    id: "b-piyasa",
    category: "binerly",
    title: "Piyasa analizi ve değer raporu",
    body: `- Piyasa Analizi > Analiz: en üstteki aramaya adresi, sokağı ya da site adını yazın, öneriden seçin. İl, ilçe, mahalle ve harita dolar.
- Bölge fiyatı için Sahibinden'de o mahallenin arama sonuçlarını kopyalayıp yapıştırın.
- Daire bilgilerini girin, tahmini değer aralığı çıkar. Raporu PDF olarak mal sahibine verin.
- Kayıtlı analizler ikinci sekmededir. Kayıtlı rapor sabit kalır; "Güncel verilerle güncelle" ile yenilenir.`,
  },
  {
    id: "b-arama-listesi",
    category: "binerly",
    title: "Günlük çalışma: Bugün aranacaklar",
    body: `Pano'daki "Bugün aranacaklar" listesi kimi aramanız gerektiğini kendisi çıkarır:
- Önce: günü gelen "tekrar ara" görevleri, mal sahibine iletilecek ya da cevap bekleyen teklifler.
- Sonra: 7 gündür bilgi verilmeyen mal sahipleri ("Rapor gönder" ile haftalık rapor).
- En son: 14 gündür aranmayan alıcılar ("Hemen" diyenlerde 7 gün).

"Ara" ile arayın, bitince "Kaydet"e basın. Görüşme geçmişe yazılır ve kişi listeden düşer. "Tekrar ara" seçerseniz o gün yeniden gelir.`,
  },
  {
    id: "b-teklif",
    category: "binerly",
    title: "Teklif takibi",
    body: `- Portföyü açın > Teklifler > "+ Teklif ekle": tutar ve kimden yeterli.
- Mal sahibini arayıp ilettikten sonra "İlettim" deyin. Cevaba göre "Kabul etti", "Karşı teklif verdi" ya da "Reddetti" seçin.
- Karşı teklif sonrası alıcı yeni tutar verirse "Alıcı yeni teklif verdi" ile ekleyin. Eski teklif silinmez, arşivde kalır.
- Tutarları sadece siz ve ofis ekibiniz görür. Mal sahibi raporuna ve müşteri portalına girmez.`,
  },
  {
    id: "b-mal-sahibi-raporu",
    category: "binerly",
    title: "Mal sahibi raporu",
    body: `- Portföy > "Mal sahibi raporu": ilanın yayında kalma süresi, gösterim sayısı, alıcı ilgisi ve bölge piyasa hareketi hazır metin olarak çıkar.
- Göndermeden önce metni düzenleyebilirsiniz. Alıcı geri bildirimlerinde alıcının adı geçiyorsa silin.
- "WhatsApp'tan gönder" dediğinizde gönderim mal sahibinin geçmişine yazılır. Pano'daki arama listesi bir hafta sonra yeniden hatırlatır.`,
  },
  {
    id: "b-portal-vitrin",
    category: "binerly",
    title: "Müşteri portalı ve vitrin",
    body: `- Müşteri portalı: müşteriniz kayıtlı e-postasıyla giriş yapar. Mülk sahibi "Mülklerim"de durumu, alıcı "Size uygun evler" ve "Gezdiğim evler"i görür, aradığı evi kendisi güncelleyebilir. Bu yüzden müşteri kartında e-posta önemlidir.
- Vitrin: ofisinizin herkese açık sayfası. Vitrinde göster işaretli portföyler, "Sizi arayalım" ve "Evim ne kadar eder?" formları burada. Linki Vitrin sekmesinden kopyalayıp ilanlarınıza ve sosyal medyaya koyun.`,
  },
];
