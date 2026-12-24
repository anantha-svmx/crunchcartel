-- Generated from 05, 06, 07. ING030 (packaging) is left out: covered by settings.packaging_paise.

insert into categories (name) values
  ('Chicken snacks'),
  ('Fries'),
  ('Burgers'),
  ('Momos (fried)'),
  ('Samosas'),
  ('Spring rolls'),
  ('Sandwich & toast'),
  ('Combos');

insert into menu_items (code,name,category_id,portion,benchmark_price_paise) values
  ('CC001','Chicken Popcorn',(select id from categories where name='Chicken snacks'),'150 g + 1 dip',10900),
  ('CC002','Chicken Peri Peri Popcorn',(select id from categories where name='Chicken snacks'),'150 g + 1 dip',11900),
  ('CC003','Chicken Nuggets',(select id from categories where name='Chicken snacks'),'8 pcs (~160 g) + 1 dip',12900),
  ('CC004','Chicken Strips',(select id from categories where name='Chicken snacks'),'5 pcs (~180 g) + 1 dip',13900),
  ('CC005','Chicken Peri Peri Strips',(select id from categories where name='Chicken snacks'),'5 pcs (~180 g) + 1 dip',14900),
  ('CC006','Chicken Cheese Ball',(select id from categories where name='Chicken snacks'),'6 pcs (~150 g)',13900),
  ('CC007','Chicken Wings',(select id from categories where name='Chicken snacks'),'5 pcs (~220 g raw)',14900),
  ('CC008','French Fries',(select id from categories where name='Fries'),'120 g',8900),
  ('CC009','Peri Peri Fries',(select id from categories where name='Fries'),'120 g',9900),
  ('CC010','Loaded Fries',(select id from categories where name='Fries'),'150 g + 40 g sauce/toppings',10900),
  ('CC011','Veg Burger',(select id from categories where name='Burgers'),'1 burger, 70 g patty',8900),
  ('CC012','Chicken Burger',(select id from categories where name='Burgers'),'1 burger, 80 g patty',11900),
  ('CC013','Crispy Chicken Burger',(select id from categories where name='Burgers'),'1 burger, 2 strips (~90 g)',13900),
  ('CC014','Veg Momos',(select id from categories where name='Momos (fried)'),'6 pcs + chutney',8900),
  ('CC015','Corn and Cheese Momos',(select id from categories where name='Momos (fried)'),'6 pcs + chutney',11900),
  ('CC016','Paneer Tikka Momos',(select id from categories where name='Momos (fried)'),'6 pcs + chutney',12900),
  ('CC017','Chicken Momos',(select id from categories where name='Momos (fried)'),'6 pcs + chutney',11900),
  ('CC018','Chicken Peri Peri Momos',(select id from categories where name='Momos (fried)'),'6 pcs + chutney',13900),
  ('CC019','Chicken Tikka Momos',(select id from categories where name='Momos (fried)'),'6 pcs + chutney',13900),
  ('CC020','Onion Samosa',(select id from categories where name='Samosas'),'6 mini pcs',4500),
  ('CC021','Chicken Samosa',(select id from categories where name='Samosas'),'4 mini pcs',6900),
  ('CC022','Veg Spring Roll',(select id from categories where name='Spring rolls'),'1 roll, cut in 4',9500),
  ('CC023','Chicken Spring Roll',(select id from categories where name='Spring rolls'),'1 roll, cut in 4',10500),
  ('CC024','Veg Sandwich',(select id from categories where name='Sandwich & toast'),'1 sandwich (3 slices bread)',5500),
  ('CC025','Veg Cheese Sandwich',(select id from categories where name='Sandwich & toast'),'1 sandwich + 1 cheese slice',6800),
  ('CC026','Ghee Bread Toast',(select id from categories where name='Sandwich & toast'),'4 slices',6000),
  ('CC027','Match Starter Combo',(select id from categories where name='Combos'),'1 veg burger + 100 g peri peri fries',15900),
  ('CC028','Power Play Combo',(select id from categories where name='Combos'),'1 chicken burger + 100 g peri peri fries + 30 g mayo',18900),
  ('CC029','Wicket Break Combo',(select id from categories where name='Combos'),'5 strips + 8 nuggets + 30 g mayo',22900),
  ('CC030','Sixer Combo',(select id from categories where name='Combos'),'5 wings + 100 g popcorn or nuggets + 100 g fries + mayo',29900);

insert into ingredients (code,name,unit,pack_qty,pack_price_paise,is_minor) values
  ('ING001','Eggless mayonnaise','g',1000,11655,false),
  ('ING002','Coated spicy chicken wings (frozen)','g',1000,35385,false),
  ('ING003','French fries 9 mm','g',2500,30135,false),
  ('ING004','Schezwan chutney sachet 20 g','pcs',50,24150,false),
  ('ING005','Chicken momos (frozen)','g',1000,30975,false),
  ('ING006','Malabar parota 80 g (frozen)','pcs',5,6200,false),
  ('ING007','Coated chicken strips (frozen)','g',1000,40215,false),
  ('ING008','Chicken nuggets (frozen)','g',1000,32445,false),
  ('ING009','Veg momos (frozen)','g',1000,28350,false),
  ('ING010','Chicken cheese balls (frozen)','pcs',50,38010,false),
  ('ING011','Chicken popcorn (frozen)','g',1000,35490,false),
  ('ING012','Frying oil','g',null,null,true),
  ('ING013','Peri peri seasoning','g',null,null,true),
  ('ING014','Burger bun','pcs',null,null,false),
  ('ING015','Veg burger patty 70 g','pcs',null,null,false),
  ('ING016','Chicken burger patty 80 g','pcs',null,null,false),
  ('ING017','Burger sauce / veg fillings','set',null,null,false),
  ('ING018','Loaded fries sauce and toppings','g',null,null,false),
  ('ING019','Corn and cheese momos','pcs',null,null,false),
  ('ING020','Paneer tikka momos','pcs',null,null,false),
  ('ING021','Chicken tikka momos','pcs',null,null,false),
  ('ING022','Onion samosa mini','pcs',null,null,false),
  ('ING023','Chicken samosa mini','pcs',null,null,false),
  ('ING024','Veg spring roll','pcs',null,null,false),
  ('ING025','Chicken spring roll','pcs',null,null,false),
  ('ING026','Bread slice','pcs',null,null,false),
  ('ING027','Cheese slice','pcs',null,null,false),
  ('ING028','Ghee','g',null,null,false),
  ('ING029','Sandwich filling','set',null,null,false);

insert into recipes (menu_code,ingredient_code,qty) values
  ('CC001','ING011',150),
  ('CC001','ING001',30),
  ('CC001','ING012',null),
  ('CC002','ING011',150),
  ('CC002','ING013',3),
  ('CC002','ING001',30),
  ('CC002','ING012',null),
  ('CC003','ING008',160),
  ('CC003','ING001',30),
  ('CC003','ING012',null),
  ('CC004','ING007',180),
  ('CC004','ING001',30),
  ('CC004','ING012',null),
  ('CC005','ING007',180),
  ('CC005','ING013',3),
  ('CC005','ING001',30),
  ('CC005','ING012',null),
  ('CC006','ING010',6),
  ('CC006','ING012',null),
  ('CC007','ING002',220),
  ('CC007','ING012',null),
  ('CC008','ING003',120),
  ('CC008','ING012',null),
  ('CC009','ING003',120),
  ('CC009','ING013',3),
  ('CC009','ING012',null),
  ('CC010','ING003',150),
  ('CC010','ING018',40),
  ('CC010','ING012',null),
  ('CC011','ING014',1),
  ('CC011','ING015',1),
  ('CC011','ING017',1),
  ('CC011','ING012',null),
  ('CC012','ING014',1),
  ('CC012','ING016',1),
  ('CC012','ING017',1),
  ('CC012','ING012',null),
  ('CC013','ING014',1),
  ('CC013','ING007',90),
  ('CC013','ING001',15),
  ('CC013','ING012',null),
  ('CC014','ING009',150),
  ('CC014','ING004',1),
  ('CC014','ING012',null),
  ('CC015','ING019',6),
  ('CC015','ING004',1),
  ('CC015','ING012',null),
  ('CC016','ING020',6),
  ('CC016','ING004',1),
  ('CC016','ING012',null),
  ('CC017','ING005',150),
  ('CC017','ING004',1),
  ('CC017','ING012',null),
  ('CC018','ING005',150),
  ('CC018','ING013',3),
  ('CC018','ING004',1),
  ('CC018','ING012',null),
  ('CC019','ING021',6),
  ('CC019','ING004',1),
  ('CC019','ING012',null),
  ('CC020','ING022',6),
  ('CC020','ING012',null),
  ('CC021','ING023',4),
  ('CC021','ING012',null),
  ('CC022','ING024',1),
  ('CC022','ING012',null),
  ('CC023','ING025',1),
  ('CC023','ING012',null),
  ('CC024','ING026',3),
  ('CC024','ING029',1),
  ('CC025','ING026',3),
  ('CC025','ING029',1),
  ('CC025','ING027',1),
  ('CC026','ING026',4),
  ('CC026','ING028',15),
  ('CC027','ING014',1),
  ('CC027','ING015',1),
  ('CC027','ING017',1),
  ('CC027','ING003',100),
  ('CC027','ING013',3),
  ('CC027','ING012',null),
  ('CC028','ING014',1),
  ('CC028','ING016',1),
  ('CC028','ING017',1),
  ('CC028','ING003',100),
  ('CC028','ING013',3),
  ('CC028','ING001',30),
  ('CC028','ING012',null),
  ('CC029','ING007',180),
  ('CC029','ING008',160),
  ('CC029','ING001',30),
  ('CC029','ING012',null),
  ('CC030','ING002',220),
  ('CC030','ING011',100),
  ('CC030','ING003',100),
  ('CC030','ING001',30),
  ('CC030','ING012',null);

insert into channels (code,commission_bps,gateway_bps) values
  ('direct',0,100),
  ('swiggy',3000,0),
  ('zomato',3000,0);

insert into settings (id) values (1);

-- ── Website fields ────────────────────────────────────────────────────────────
-- From 05_menu_master.csv (veg/non-veg, order) and 08_brand_guide.md (descriptions, bestsellers).
-- Updates only, so it is safe to re-run on a database that is already seeded.
-- Deliberately NOT set here: prices, is_active (all N in the CSV) and allergens (need real recipes).
-- Descriptions for codes not in the brand guide are draft copy: check before going live.

update categories c set sort_order = v.s
from (values
  ('Chicken snacks', 1), ('Fries', 2), ('Burgers', 3), ('Momos (fried)', 4),
  ('Samosas', 5), ('Spring rolls', 6), ('Sandwich & toast', 7), ('Combos', 8)
) as v(n, s)
where c.name = v.n;

update menu_items m
set is_veg = v.veg, description = v.d, is_bestseller = v.best, sort_order = v.s
from (values
  ('CC001', false, 'Small bites, big crunch. Built for one more episode.', true, 1),
  ('CC002', false, 'The popcorn you know, with a peri peri punch.', true, 2),
  ('CC003', false, 'Eight nuggets, one dip. Share them or don''t.', false, 3),
  ('CC004', false, 'Long, crisp and made for dunking.', true, 4),
  ('CC005', false, 'Our strips, with a peri peri kick.', false, 5),
  ('CC006', false, 'Crisp outside, cheesy chicken inside.', false, 6),
  ('CC007', false, 'Bone-in, crisp-edged, zero table manners required.', true, 7),
  ('CC008', true,  'Salted, crisp, no fuss.', false, 8),
  ('CC009', true,  'Fries with attitude. Sharing is your call.', true, 9),
  ('CC010', true,  'Fries under sauce and toppings. Bring a fork.', true, 10),
  ('CC011', true,  'Crisp veg patty in a soft bun.', false, 11),
  ('CC012', false, 'Crisp chicken patty, soft bun, done.', false, 12),
  ('CC013', false, 'Two crispy strips in a bun. The late-shift fix.', true, 13),
  ('CC014', true,  'Fried momos, veg inside, chutney on the side.', false, 14),
  ('CC015', true,  'Fried momos with corn and cheese inside.', false, 15),
  ('CC016', true,  'Fried momos, paneer tikka inside, chutney on the side.', true, 16),
  ('CC017', false, 'Crisp outside, chicken inside, gone in minutes.', true, 17),
  ('CC018', false, 'Chicken momos with a peri peri kick.', false, 18),
  ('CC019', false, 'Fried momos, chicken tikka inside.', false, 19),
  ('CC020', true,  'Six mini samosas, onion filling.', false, 20),
  ('CC021', false, 'Four mini samosas, spiced chicken inside.', false, 21),
  ('CC022', true,  'One crisp roll, cut in four.', false, 22),
  ('CC023', false, 'One crisp chicken roll, cut in four.', false, 23),
  ('CC024', true,  'Three-layer veg sandwich. Simple and solid.', false, 24),
  ('CC025', true,  'The veg sandwich, plus a slice of cheese.', false, 25),
  ('CC026', true,  'Four slices, toasted in ghee.', false, 26),
  ('CC027', true,  'Veg burger and peri peri fries. Your opening move.', false, 27),
  ('CC028', false, 'Chicken burger, peri peri fries, mayo.', false, 28),
  ('CC029', false, 'Strips, nuggets, mayo. Built for the innings break.', false, 29),
  ('CC030', false, 'Wings, popcorn or nuggets, fries, mayo. Feed the crew.', true, 30)
) as v(code, veg, d, best, s)
where m.code = v.code;

-- ── Stock defaults ────────────────────────────────────────────────────────────
-- Reorder level = enough for 10 portions of the ingredient's biggest use. Safe to re-run.
-- Stock starts at 0, so mark ingredients low without raising one alert each.
alter table ingredients disable trigger ingredients_low_stock;
update ingredients i set reorder_level = x.lvl
from (
  select r.ingredient_code, max(r.qty) * 10 as lvl
  from recipes r join ingredients g on g.code = r.ingredient_code
  where r.qty > 0 and not g.is_minor
  group by r.ingredient_code
) x
where i.code = x.ingredient_code and i.reorder_level is null;
update ingredients set is_low = (reorder_level is not null and stock_qty <= reorder_level);
alter table ingredients enable trigger ingredients_low_stock;
