"""One-off: give every category and subcategory a real Tabler SVG icon.

Rewrites the ``icon`` fields of ``backend/app/db/seed_data/categories.json``
in place. Then push them into the database with ``nomax seed-categories``
(inside the API container: ``docker compose exec api nomax seed-categories``).
The seed only replaces legacy emoji icons, so icons later picked in the
dashboard are never overwritten.

Usage:
    python3 scripts/apply_category_icons.py --tabler /tmp/tabler.json
    python3 scripts/apply_category_icons.py            # downloads the Tabler set
"""

import argparse
import json
import urllib.request
from pathlib import Path

TABLER_URL = "https://raw.githubusercontent.com/iconify/icon-sets/master/json/tabler.json"
SEED_PATH = Path(__file__).resolve().parents[1] / "backend/app/db/seed_data/categories.json"

# Tabler's own glyph defaults, so a bare path still renders as a line icon.
SVG_TEMPLATE = (
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" '
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">{body}</svg>'
)

CATEGORY_ICONS = {'خودرو و حمل\u200cونقل': 'car',
 'ساختمان و تأسیسات': 'building',
 'دیجیتال و فناوری': 'device-mobile',
 'خوراک و رستوران': 'tools-kitchen-2',
 'کشاورزی و دام': 'plant-2',
 'زیبایی و آرایش': 'scissors',
 'خرده\u200cفروشی و پوشاک': 'shopping-bag',
 'خدمات عمومی و تعمیرات': 'tool',
 'آموزش و پرورش': 'school',
 'پزشکی و درمان': 'medical-cross',
 'ورزش و تفریح': 'ball-football',
 'هنر و سرگرمی': 'palette',
 'حیوانات خانگی': 'paw',
 'کتاب و نوشت\u200cافزار': 'book',
 'خدمات اداری و مالی': 'briefcase',
 'اقامت و گردشگری': 'bed',
 'ابزار و تجهیزات': 'tools',
 'سایر': 'dots'}

CATEGORY_SUBCATEGORY_ICONS = {'خودرو و حمل\u200cونقل': {'مکانیک': 'engine',
                           'برق خودرو': 'bolt',
                           'جلوبندی و تعلیق': 'car-suspension',
                           'قطعات یدکی': 'manual-gearbox',
                           'صافکاری و نقاشی': 'spray',
                           'لاستیک و باتری': 'battery-automotive',
                           'آژانس و تاکسی': 'steering-wheel',
                           'حمل و نقل': 'truck-delivery',
                           'پمپ بنزین و خدمات': 'gas-station',
                           'موتورسیکلت': 'motorbike',
                           'اجاره خودرو': 'key',
                           'سایر': 'dots'},
 'ساختمان و تأسیسات': {'لوله کشی': 'faucet',
                       'برق کاری': 'bulb',
                       'نقاشی ساختمان': 'paint',
                       'بنایی و کاشی کاری': 'trowel',
                       'درب و پنجره': 'door',
                       'کولر و اسپلیت': 'air-conditioning',
                       'نجاری و کابینت': 'wood',
                       'پیمانکاری ساختمان': 'crane',
                       'کلیدسازی': 'key',
                       'شیشه بری': 'glass',
                       'کاشی و سرامیک': 'grid-3x3',
                       'ایزوگام و عایق': 'umbrella',
                       'آسانسور': 'elevator',
                       'سایر': 'dots'},
 'دیجیتال و فناوری': {'تعمیر موبایل': 'device-mobile',
                      'تعمیر کامپیوتر و لپ\u200cتاپ': 'device-laptop',
                      'فروش موبایل و لوازم': 'device-camera-phone',
                      'فروش کامپیوتر': 'device-desktop',
                      'چاپ و پرینت': 'printer',
                      'عکاسی و فیلم\u200cبرداری': 'camera',
                      'شبکه و اینترنت': 'wifi',
                      'ماهواره و آنتن': 'satellite',
                      'طراحی سایت و دیجیتال': 'code',
                      'گیم\u200cنت و کافی\u200cنت': 'device-gamepad',
                      'سایر': 'dots'},
 'خوراک و رستوران': {'رستوران سنتی': 'tools-kitchen-2',
                     'فست\u200cفود و پیتزا': 'pizza',
                     'ساندویچ و برگر': 'burger',
                     'کافه و کافی\u200cشاپ': 'coffee',
                     'قنادی و شیرینی': 'cake',
                     'نانوایی': 'bread',
                     'آبمیوه و بستنی': 'ice-cream',
                     'کبابی': 'grill',
                     'غذای خانگی': 'chef-hat',
                     'کیترینگ و مراسم': 'tools-kitchen-3',
                     'لبنیات': 'milk',
                     'سایر': 'dots'},
 'کشاورزی و دام': {'بذر و کود': 'seedling',
                   'ماشین\u200cآلات کشاورزی': 'tractor',
                   'نخل و خرما': 'tree',
                   'باغداری و مرکبات': 'lemon',
                   'دامداری': 'horse',
                   'مرغداری و طیور': 'feather',
                   'دامپزشکی': 'stethoscope',
                   'زنبورداری و عسل': 'hexagons',
                   'آبیاری و تجهیزات': 'droplet',
                   'خدمات کشاورزی': 'wheat',
                   'گلخانه': 'plant-2',
                   'سایر': 'dots'},
 'زیبایی و آرایش': {'آرایشگاه مردانه': 'razor',
                    'آرایشگاه زنانه': 'scissors',
                    'ناخن و مانیکور': 'hand-finger',
                    'میکاپ و گریم': 'brush',
                    'ماساژ و اسپا': 'massage',
                    'اپیلاسیون': 'razor-electric',
                    'پوست و مراقبت': 'droplet',
                    'کاشت و مراقبت مو': 'cut',
                    'فروش لوازم آرایشی': 'perfume',
                    'سایر': 'dots'},
 'خرده\u200cفروشی و پوشاک': {'پوشاک زنانه': 'hanger',
                             'پوشاک مردانه': 'shirt',
                             'پوشاک بچه\u200cگانه': 'baby-carriage',
                             'کفش و صندل': 'shoe',
                             'کیف و چرم': 'shopping-bag',
                             'طلا و جواهر': 'diamond',
                             'لوازم هدیه و کادو': 'gift',
                             'سوپرمارکت': 'shopping-cart',
                             'خشکبار و آجیل': 'acorn',
                             'عطر و ادکلن': 'perfume',
                             'پارچه و خیاطی': 'needle-thread',
                             'فرش و موکت': 'layout-grid',
                             'لوازم خانگی': 'fridge',
                             'سایر': 'dots'},
 'خدمات عمومی و تعمیرات': {'تعمیر لوازم خانگی': 'tool',
                           'تعمیر تلویزیون و صوتی': 'device-tv',
                           'خشکشویی و اتوشویی': 'ironing',
                           'قالیشویی': 'wash',
                           'باربری و اسباب\u200cکشی': 'truck-loading',
                           'کلیدسازی و قفل': 'lock',
                           'سمپاشی و کنترل آفات': 'bug',
                           'کارواش': 'bubble',
                           'آبگرمکن و پکیج': 'flame',
                           'ساعت\u200cسازی': 'clock',
                           'کفاشی و تعمیر کفش': 'shoe',
                           'سایر': 'dots'},
 'آموزش و پرورش': {'مدرسه ابتدایی': 'school',
                   'مدرسه متوسطه اول': 'school-bell',
                   'دبیرستان': 'school-pin',
                   'هنرستان': 'palette',
                   'دانشگاه و آموزش عالی': 'certificate',
                   'آموزشگاه زبان': 'language',
                   'آموزشگاه کنکور': 'book',
                   'آموزشگاه موسیقی': 'music',
                   'آموزشگاه هنر': 'brush',
                   'آموزشگاه ورزشی': 'ball-football',
                   'آموزشگاه کامپیوتر': 'cpu',
                   'آموزشگاه علمی': 'microscope',
                   'مهدکودک و پیش\u200cدبستانی': 'blocks',
                   'کلاس خصوصی': 'chalkboard-teacher',
                   'آموزشگاه فنی و حرفه\u200cای': 'tools',
                   'سایر': 'dots'},
 'پزشکی و درمان': {'دندانپزشکی': 'dental',
                   'پزشک عمومی': 'stethoscope',
                   'داروخانه': 'pill',
                   'آزمایشگاه': 'test-pipe',
                   'تصویربرداری': 'body-scan',
                   'متخصص قلب': 'heartbeat',
                   'متخصص مغز و اعصاب': 'brain',
                   'متخصص اطفال': 'mood-kid',
                   'متخصص ارتوپدی': 'bone',
                   'چشم\u200cپزشکی': 'eye',
                   'گوش، حلق و بینی': 'ear',
                   'پوست و مو': 'face-mask',
                   'زنان و زایمان': 'woman',
                   'فیزیوتراپی': 'stretching',
                   'بیمارستان و درمانگاه': 'hospital',
                   'سایر': 'dots'},
 'ورزش و تفریح': {'باشگاه ورزشی': 'dumbbell',
                  'استخر و شنا': 'swimming',
                  'فوتبال و فوتسال': 'ball-football',
                  'ورزش\u200cهای رزمی': 'karate',
                  'یوگا و پیلاتس': 'yoga',
                  'دوچرخه\u200cسواری': 'bike',
                  'شهربازی و تفریح': 'building-carousel',
                  'بیلیارد و بولینگ': 'sport-billiard',
                  'کمپینگ و طبیعت\u200cگردی': 'tent',
                  'سایر': 'dots'},
 'هنر و سرگرمی': {'عکاسی حرفه\u200cای': 'camera',
                  'سینما و تئاتر': 'movie',
                  'موسیقی': 'music',
                  'نقاشی و طراحی': 'palette',
                  'صنایع دستی': 'needle-thread',
                  'سرگرمی و بازی': 'device-gamepad',
                  'برگزاری مراسم': 'confetti',
                  'سایر': 'dots'},
 'حیوانات خانگی': {'پت شاپ': 'paw',
                   'دامپزشکی حیوانات خانگی': 'stethoscope',
                   'آرایش حیوانات': 'brush',
                   'پانسیون حیوانات': 'home',
                   'آموزش حیوانات': 'dog',
                   'سایر': 'dots'},
 'کتاب و نوشت\u200cافزار': {'فروشگاه کتاب': 'book',
                            'نوشت\u200cافزار': 'pencil',
                            'لوازم اداری': 'paperclip',
                            'کیف و کوله': 'backpack',
                            'دفتر و کاغذ': 'notebook',
                            'لوازم هنری': 'palette',
                            'سایر': 'dots'},
 'خدمات اداری و مالی': {'دفتر پیشخوان دولت': 'id-badge',
                        'دفتر اسناد رسمی': 'file-certificate',
                        'وکیل و مشاور حقوقی': 'gavel',
                        'بیمه': 'shield-check',
                        'حسابداری': 'calculator',
                        'خدمات بانکی': 'building-bank',
                        'دفتر تاکسی': 'phone-call',
                        'مشاور املاک': 'home',
                        'آژانس مسافرتی': 'plane',
                        'سایر': 'dots'},
 'اقامت و گردشگری': {'هتل و مسافرخانه': 'hotel-service',
                     'اقامتگاه بوم\u200cگردی': 'building-cottage',
                     'تور و گردشگری': 'bus',
                     'جاذبه تاریخی': 'building-monument',
                     'جاذبه طبیعی': 'mountain',
                     'سایر': 'dots'},
 'ابزار و تجهیزات': {'ابزار برقی': 'hammer-drill',
                     'ابزار دستی': 'hammer',
                     'پیچ، مهره و یراق': 'nut',
                     'جوشکاری و تجهیزات صنعتی': 'flame',
                     'کمپرسور و ابزار بادی': 'gauge',
                     'ابزار باغبانی و کشاورزی': 'shovel',
                     'ابزار اندازه\u200cگیری': 'ruler-measure',
                     'ایمنی و لباس کار': 'helmet',
                     'ابزار تعمیرگاه خودرو': 'building-garage',
                     'تعمیر و تیز کردن ابزار': 'scissors',
                     'سایر': 'dots'},
 'سایر': {'سایر': 'dots'}}


def load_tabler(path: str | None) -> dict[str, str]:
    if path:
        raw = Path(path).read_text(encoding="utf-8")
    else:
        with urllib.request.urlopen(TABLER_URL, timeout=120) as response:
            raw = response.read().decode("utf-8")
    return {name: icon["body"] for name, icon in json.loads(raw)["icons"].items()}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--tabler", help="local Iconify tabler.json (downloaded when omitted)")
    args = parser.parse_args()

    bodies = load_tabler(args.tabler)
    data = json.loads(SEED_PATH.read_text(encoding="utf-8"))

    missing: list[str] = set()
    for category in data:
        category_icon = CATEGORY_ICONS.get(category["name"], "help-circle")
        icons = CATEGORY_SUBCATEGORY_ICONS.get(category["name"], {})
        for record in [category, *category["subcategories"]]:
            name = category_icon if record is category else icons.get(record["name"], category_icon)
            if name not in bodies:
                missing.add(name)
                continue
            record["icon"] = SVG_TEMPLATE.format(body=bodies[name])

    if missing:
        raise SystemExit(f"unknown Tabler icons: {sorted(missing)}")
    SEED_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"icons written to {SEED_PATH.name}")


if __name__ == "__main__":
    main()
