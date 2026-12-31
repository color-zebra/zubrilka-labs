-- База четвёртого практикума: учебный «Ключ» 1 июля 2032 года. Все люди, почты и номера выдуманы.
-- Пароли — слова через чёрточку, у гостьи Ольги это sochi-veter-8919. В базе лежат только соль и отпечаток scrypt.
CREATE TABLE people (
  id integer PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  phone text NOT NULL UNIQUE,
  password text NOT NULL,
  -- Профиль (урок 4-3). Первые два поля человек правит сам, остальные ставит только «Ключ».
  city text NOT NULL DEFAULT '',
  about text NOT NULL DEFAULT '',
  bonus integer NOT NULL DEFAULT 0,
  verified boolean NOT NULL DEFAULT false,
  role text NOT NULL DEFAULT 'guest'
);

INSERT INTO people VALUES
  (1, 'Ольга Белова', 'olga@example.com', '+79001000001', 'dc90cf07de907ccc:699a40f55af5094d9f68b5671c8650340149a0af2b49fb2d9e5b804180f5f313'),
  (2, 'Игорь Лунёв', 'igor@example.com', '+79001000002', 'dbc4579ae2b3ab29:f316d271195391d3c0dc2b3dd35a8475739668fc5c333e9f7c1dbed5ab42adb6'),
  (3, 'Марина Седых', 'guest3@example.com', '+79001000003', 'ba76992a60790743:6432d4da7f8b7d4e62b6a2865d07a3c9c218512d9d2c37f3e512ff79234e0c70'),
  (4, 'Павел Корнеев', 'guest4@example.com', '+79001000004', '51e0ed5c000f3205:64c2e2558161334fa49c7d4f696a8d6deb94f4532575b480d343acec42c10e29'),
  (5, 'Лидия О''Нил', 'lidia@example.com', '+79001000005', 'cc4efc6ae0d270fd:115ff46549b4ff15898fed8a9f624f0d9e0ab097d3fe8507ce6bce9600692d74'),
  (6, 'Денис Фомин', 'guest6@example.com', '+79001000006', 'ae37d7031bfe91f3:ac67d315c0dfb05f5d4965e7b0de7dd6c19e5a83f8d210915516f94967bb6b9d'),
  (7, 'Алла Гринь', 'guest7@example.com', '+79001000007', '2ab204d76cdcec46:71e6c1403d3e81db3c9ab5ea510bddbfe0c0104f8ba6f690f52ac2ee7e447d82'),
  (8, 'Роман Яшин', 'guest8@example.com', '+79001000008', '132f322bdc46f8e3:62450f012305b7c3d47b8913e135218b7df88250110938385eeaad5a55e12e86'),
  (9, 'Инга Мельник', 'guest9@example.com', '+79001000009', '966af28110260703:f15c6b4b9e992a06816ba8bee734b141671177142d37fe03350789c63ac78940'),
  (10, 'Степан Власов', 'guest10@example.com', '+79001000010', 'c4fa968a1f153361:b8432aa0f8eb10551dd716bbe389f3625e5d1b62d3426569fc445e86bdae6b29'),
  (11, 'Юлия Тарасова', 'guest11@example.com', '+79001000011', 'd109b006e6d7f49e:b1d1d46463c7f4dd0a0a6522c73258ed6dfceea61f9cb64c23eeee95184cc1c8'),
  (12, 'Глеб Осипов', 'guest12@example.com', '+79001000012', 'ed68b5515855537a:6e7c989fa7f9a22c199f3f811ffbe43a3b1724e772bbc358dcddc56938ea1806'),
  (13, 'Ольга Белова', 'guest13@example.com', '+79001000013', '0aeee6a92dcaa89d:5d83de0c34ac1fcb8142cedd59103f309f6d87b4e53b6f631eef28f1a2c7d76c'),
  (14, 'Игорь Лунёв', 'guest14@example.com', '+79001000014', '3ba34a197e698c88:940f31a9ac26cec2f34618f60aee0d497da9a716809593aedf3a17dba8a6b6cf'),
  (15, 'Марина Седых', 'guest15@example.com', '+79001000015', 'dd726a7a24ca7c6e:527d6e7b1fa9727aa527bb5e1aefae60a11a813672dc5f962988b4907cf0ca27'),
  (16, 'Павел Корнеев', 'guest16@example.com', '+79001000016', '5e72c6c74017a93c:5389a567f3d9eba0d8e1587e9482c440ffb68418a8f7660b31fd7dbfa564108b'),
  (17, 'Лидия О''Нил', 'guest17@example.com', '+79001000017', '8f732f87457510d9:37c6cd04ef6b36c1d8b0de01753a50e3198706a9afa8ef7c5beb7395bb24a26c'),
  (18, 'Денис Фомин', 'guest18@example.com', '+79001000018', '3ab5a42d1f4695c3:92fbf8355455fbd29013f2d738903564fb2670050e9da9203f0beb53a1c01e3a'),
  (19, 'Алла Гринь', 'guest19@example.com', '+79001000019', '18f8a64ee7f7b124:1faf2c845fdbbc8b8e18becd1dc0c9d0fc1f27742825232bbff919f39aefa17f'),
  (20, 'Роман Яшин', 'guest20@example.com', '+79001000020', '47edb4d13b026f76:0473d519293cf445d52a83dc5ebee6cc514dea6127f2ee5691b2795a6aeb6cba'),
  (21, 'Инга Мельник', 'guest21@example.com', '+79001000021', '966b336577e38db2:dee0715aec6f2c40edd1a37a20dd426720740062d979159caffb8c024944a08e'),
  (22, 'Степан Власов', 'guest22@example.com', '+79001000022', '6626e0d24e096d7a:4d3cb0a4ecfdc2095d724926f0305b722f7d9b84edc204df0657750e006f78e8'),
  (23, 'Юлия Тарасова', 'guest23@example.com', '+79001000023', 'ba24c84546e8d38e:1b7b03d6aec728844b8af9246bc03833f268bec02b4594b5c89dbc1692f71d9d'),
  (24, 'Глеб Осипов', 'guest24@example.com', '+79001000024', '16dfe28f1108d0c5:356e902c0c64e0cc80e5a2f8d5d5eada672fb0bcf3fc2e8f208398123ec42d35'),
  (25, 'Ольга Белова', 'guest25@example.com', '+79001000025', '0229972a84a91eec:9186f0b411e6262270e0019029d282b64b3163129f75633184319206728211d7'),
  (26, 'Игорь Лунёв', 'guest26@example.com', '+79001000026', '4af6975f9ffe6a82:ae51c4c0d93f21bb42426917514060a08a11affb7048d750460cc0b9bf4bf4ce'),
  (27, 'Марина Седых', 'guest27@example.com', '+79001000027', 'a4936aec2e1aefe4:a622fc599e707260ef2e52dbd2b3274e9417418443b90294ae75a4fa746862c9'),
  (28, 'Павел Корнеев', 'guest28@example.com', '+79001000028', '6a5858c8f0cbbe25:4566e51452a0bd41659356c7b1712b19ce6e317907c7b9b6bec3ea6a203d3807'),
  (29, 'Лидия О''Нил', 'guest29@example.com', '+79001000029', 'ada1c244f9b529e7:4089f06ad2b43fbdeba6a0217df4ca901fb2da04edab0a2d5994d173e3fcb85f'),
  (30, 'Денис Фомин', 'guest30@example.com', '+79001000030', 'abc94605db36d415:1a42b31d4542dc95db53e81697ae89307758457a167870958c6129e47f7adf94'),
  (31, 'Алла Гринь', 'guest31@example.com', '+79001000031', '72335e0bca6f483a:d6f03bd91346747b4ad43f1a72d2100de8ff95ff5c43f753b9ac99abed4b82a9'),
  (32, 'Роман Яшин', 'guest32@example.com', '+79001000032', '3e4bed31cd859188:df55a3686535643db84158484f0da95ebfe7ddf6b46d43ebcd70d4c233c540ed'),
  (33, 'Инга Мельник', 'guest33@example.com', '+79001000033', '1a0c50da7d4c804e:f491d9ff196744b4e26935b2ab968f22117f3b580e3d16660d8cd89e6bd0438a'),
  (34, 'Степан Власов', 'guest34@example.com', '+79001000034', 'e9ccc775215c83cf:46c0af8feee7284a3c5ec4283410350ea70a5d6c2fa5c09f1d80ef73e977aed0'),
  (35, 'Юлия Тарасова', 'guest35@example.com', '+79001000035', '2cffad06b44605b8:5f0dbb7914267f517a78f99919cbc9d298901b35d32fd22ce681d29d8fd42084'),
  (36, 'Глеб Осипов', 'guest36@example.com', '+79001000036', '45a4033f5622933d:289c34023092f0722de35521737f8fc235f74a8c5d340a39b1d35bf01c5f9265'),
  (37, 'Ольга Белова', 'guest37@example.com', '+79001000037', 'd049417831adab5f:156e910e0cd77f67c938bafae16722f2874c16fa9c12db0f5c4532f2808eddbd'),
  (38, 'Игорь Лунёв', 'guest38@example.com', '+79001000038', 'faafb6a52ebeb103:32341875cf535f358c74718e889559a58af041ae36ee835c7c05c09b1bd1e3e5'),
  (39, 'Марина Седых', 'guest39@example.com', '+79001000039', 'f0058bf69368a615:8c024f047d2507229ac9352765a9ec5903d959efafd937314bbb586efc6a7008'),
  (40, 'Павел Корнеев', 'guest40@example.com', '+79001000040', '6b578219ca8ace2e:8642ecec82abadbf15758b722df27fa2bf7a9487b8f87693a93ca6a97ad8b781'),
  (41, 'Лидия О''Нил', 'guest41@example.com', '+79001000041', '07e20a69bd10fd84:08c1411b6e14b24843308254797efd8a6b6a3d5f8ced6e15566d0a10d7fa1795'),
  (42, 'Денис Фомин', 'guest42@example.com', '+79001000042', 'ba5bf48c9d94fef6:8e57be7b5d2cf860422a2d7c3e7e7e91a4a3be0df9ba9c7afafac95216503b24'),
  (43, 'Алла Гринь', 'guest43@example.com', '+79001000043', '8e4862519a54ec35:2481c299db2218dc1c949d0a56d102b643b0c906db36e81a5ec5c6b94a2bc726'),
  (44, 'Роман Яшин', 'guest44@example.com', '+79001000044', 'af363dbd455a2710:52b0dc4fa7831ed365e0052e247d25eacce7075ce856b616e319fa8314e51774'),
  (45, 'Инга Мельник', 'guest45@example.com', '+79001000045', '0d6f77ef16a2c53e:117964ce9e48e98ea8d1f97d5a7c3a7d2c97fb364e98c13a1d59b609dcf4e6a6'),
  (46, 'Степан Власов', 'guest46@example.com', '+79001000046', 'e59c17546286ba68:ea9609037c8547898d327c2279aa1983a64d33a2df30d4d79ecd8bf5cd742530'),
  (47, 'Юлия Тарасова', 'guest47@example.com', '+79001000047', 'b83b47ecc43d41e2:9fb294b5728065e28b4ade164f630985a1b4c6adc6da200feb4dae9d24717062'),
  (48, 'Глеб Осипов', 'guest48@example.com', '+79001000048', '9803707d44c94f6b:14b5b911041e5a7e6d97c53c3bae5af80a4a0328d6861833f524ec4222ec3b05'),
  (49, 'Ольга Белова', 'guest49@example.com', '+79001000049', 'd3007570d61c1b01:9ece4310e308ff6ccd8b871c44e8d8d0370b96cf7824a662872d476428ff6a1c'),
  (50, 'Игорь Лунёв', 'guest50@example.com', '+79001000050', '9fd30c0275f8a097:693f233d9ebf575e8e91913961543fc031db8142763b15a2cc1020baa2e5f5f1'),
  (51, 'Марина Седых', 'guest51@example.com', '+79001000051', '07ab2063398ebba5:776168cadb8dc6082c42e3fd818532ff0eaaa0d9c8f44f2d82a3ee3f38056e41'),
  (52, 'Павел Корнеев', 'guest52@example.com', '+79001000052', '577a2c1541b52ff1:b45630dc0ababbcfc2e8f3ce184feb23e7ce8ccc06b1a962a6c4253f934a891e'),
  (53, 'Лидия О''Нил', 'guest53@example.com', '+79001000053', 'c654ad90f9d4c2e9:f71ecacfeef1ac1bdcef4da8638cb82b45923120b508a6d3523d26a5735eaf65'),
  (54, 'Денис Фомин', 'guest54@example.com', '+79001000054', '39108b9a585f2d1f:a8ee77cbfd9691b7ce0f471e9f9af52019a2030f0e606518fd3460a043a8d79f'),
  (55, 'Алла Гринь', 'guest55@example.com', '+79001000055', '37c9eac5cd904631:308adbe921532902e40ad1bba4e08d88d1c2ec0439007e5e79f3f7aebc920a92'),
  (56, 'Роман Яшин', 'guest56@example.com', '+79001000056', '0cab8966d2ef6553:fc86721afbfd894155b88787d1c620b7092f333ee707f032134aebf4734522d7'),
  (57, 'Инга Мельник', 'guest57@example.com', '+79001000057', 'b19dabd1d3c996d4:1268920cd7ab5fc32a897a5c3a04818a8b39227e8c1a967de42d15f144232ce4'),
  (58, 'Степан Власов', 'guest58@example.com', '+79001000058', '84b6b83602d555fb:e1b65cf2f496f506a7b2420819bcec40375392e65d2042250f7cbc178c0a1011'),
  (59, 'Юлия Тарасова', 'guest59@example.com', '+79001000059', '9b1ba2f8ddc5e421:f1b97b41a85263625fd410ec4b9ccf8efad2fd2bdc38115800f7ef63c8427cd6'),
  (60, 'Глеб Осипов', 'guest60@example.com', '+79001000060', '72b44c9b6ebb06f7:a353e4a784b5421f50d5e25f88dfb1735770713aaff587483d02d422a867c874'),
  (61, 'Ольга Белова', 'guest61@example.com', '+79001000061', '07e485cbded6bcc9:f35e4bfcd4aa2070ea4a912d0fe9d219bbbc382e1ead5d2fc8389885f1474c9b'),
  (62, 'Игорь Лунёв', 'guest62@example.com', '+79001000062', '0ee75642c8390f01:428818c46471f7f8fcf208451a9914eccc5d1dfda414f3f797850f408d349a49'),
  (63, 'Марина Седых', 'guest63@example.com', '+79001000063', '660302f7455c9e77:ac377809d8a0064f77ec3a9caa8fef767254fb34e99aa152415bcf004f995bf1'),
  (64, 'Павел Корнеев', 'guest64@example.com', '+79001000064', '846e98cfe273b3f4:3d95c8340766d645930bcd1e5d9f81284454438f297d6b348e8d576542e13eca'),
  (65, 'Лидия О''Нил', 'guest65@example.com', '+79001000065', '91e1f83b375d0a1f:e3c2cd134065f19551eec7b5230e504680c863194f10926fb54b24dd7ec1c676'),
  (66, 'Денис Фомин', 'guest66@example.com', '+79001000066', 'c3dc0bbbfd789732:aa80eb4f8d55fcae177f3d72616987da31561780bd624a6fc6934c91ecb74982'),
  (67, 'Алла Гринь', 'guest67@example.com', '+79001000067', 'fd7580ab32e63aab:f442798764e77a0562502d812d4a22b187f98891f2922921c52169a77015dfa1'),
  (68, 'Роман Яшин', 'guest68@example.com', '+79001000068', '9451b5cf6abac610:cfb7eb17729cda7ccf5a0476ce712af135cf7de35af32bc1da74a0d24a1b5771'),
  (69, 'Инга Мельник', 'guest69@example.com', '+79001000069', '2602a5af294eaf98:cce01c920dced2ccb0ad99384cd0d146d728cc8806428b48bf6b2dc8b541febb'),
  (70, 'Степан Власов', 'guest70@example.com', '+79001000070', 'b48315d9c8652f46:8ab50fb4d64796b8f31517d6606c4e48d3d89217ce74db61a730e11dd5bb912a'),
  (71, 'Юлия Тарасова', 'guest71@example.com', '+79001000071', '48cf95c465de4fa5:d2de00756362281162c0e2c25f73a79dd6acb826e15f91d8b0a22f040378e3d1'),
  (72, 'Глеб Осипов', 'guest72@example.com', '+79001000072', 'e220abc309380ef7:e4d8179700a388208562a2a3cf678c91442a7dc1b4981afac25460ceeb6c4064'),
  (73, 'Ольга Белова', 'guest73@example.com', '+79001000073', '2624f02cb5abb94f:89739b9b5e7cdb7cf779725e6d5d6611ecc28e44109fd822059ad4c60ca12da3'),
  (74, 'Игорь Лунёв', 'guest74@example.com', '+79001000074', 'e270d03bf5efcbd4:97d68171c9ef2bbb0e7d3beabef164f9b989195054d130c8d4f1ba709f9f0942'),
  (75, 'Марина Седых', 'guest75@example.com', '+79001000075', '63a4e149c748627c:f288d839ae93f3712a3d4f8672f18303746c5ea5ff80f6aa28789e40fbf7ef10'),
  (76, 'Павел Корнеев', 'guest76@example.com', '+79001000076', 'f4dfb9fd85b92441:e9b9eb724809ce096ba0c33897a541dea3e00fade6659d31124cace7d1ac8afe'),
  (77, 'Лидия О''Нил', 'guest77@example.com', '+79001000077', '9de1bf6336d8f99e:4d2e832c7df5788f4037a705c7d7f518420637d2ae81147e85d6e7a0b41e8e63'),
  (78, 'Денис Фомин', 'guest78@example.com', '+79001000078', 'a3de84f262537e23:e3af511f98b12198485546e5dafaca039a58a316ea7e605231864364968d17f9'),
  (79, 'Алла Гринь', 'guest79@example.com', '+79001000079', 'f0e872993aab5c01:b4269e68312ec39dcb8e7ff8aa767246ee9f9eddd46b4314d056dea0cffe5a01'),
  (80, 'Роман Яшин', 'guest80@example.com', '+79001000080', '71fe315870761678:ee2431da289f2edeeb62c012a5b3e039107fa287b990cf479913f156be8656ba'),
  (81, 'Инга Мельник', 'guest81@example.com', '+79001000081', '05da7febd2980c24:d159d6f31e417cb469fa0f494e295a643a4de16a1495ec9e66df48aabab23b77'),
  (82, 'Степан Власов', 'guest82@example.com', '+79001000082', 'c5e1cd0dc6df4cb8:4d41f83fd6a8f24c9780ffa8bcb9dd2949e716957f7188b1ab1e7c193d032267'),
  (83, 'Юлия Тарасова', 'guest83@example.com', '+79001000083', 'b6a5d3922996d270:179139317534a4c5acb4ba1a1ddee431ab23e41ec8598688c0dced6ea28c3459'),
  (84, 'Глеб Осипов', 'guest84@example.com', '+79001000084', 'd5041927e1e7630c:373b2ddfbc47cd7bcb3e2ffe8af3abcc67b9211eb5a6d99e996a53729e36d496'),
  (85, 'Ольга Белова', 'guest85@example.com', '+79001000085', '8af1fc5139b50b22:ad532380d17e92d565d85a4caf8ef6bac8c55e202124eed2deab1b193d544da9'),
  (86, 'Игорь Лунёв', 'guest86@example.com', '+79001000086', 'e69fa5e5c96f3ef0:a6ce8a6673e5b83b57f2fbecbf04125559d318819c778b3b1df1328cbde8bcaa'),
  (87, 'Марина Седых', 'guest87@example.com', '+79001000087', '8f28d54cff8328bd:ab495c4d09b20be0982265acb02b8689f1bbe7832fed7a1c817c2a42d2c64149'),
  (88, 'Павел Корнеев', 'guest88@example.com', '+79001000088', 'a90aa8d700602c6f:e4d90582030ace50f5cec192181e184b92056a7b814c9176622347f4e604f885'),
  (89, 'Лидия О''Нил', 'guest89@example.com', '+79001000089', '116bc89700f49b27:c86ca7078c530fb710f4327d35f380902f6dfd6c3113029a8195f03419b5b3dd'),
  (90, 'Денис Фомин', 'guest90@example.com', '+79001000090', 'c03136957f64cd1f:6fa2cae537f97de576328fb3996626346018cbad2a94f843d5a5c3170010ea97'),
  (91, 'Алла Гринь', 'guest91@example.com', '+79001000091', '564c78ba8fa87dd7:aa760bbe3b2325e35ae24c1f2f07c54c79b19d034e396c95076daa0a58428bb8'),
  (92, 'Роман Яшин', 'guest92@example.com', '+79001000092', '97e170a7ca950b57:a4911cc6ff10b98121afbd633ce99d010bb69cc5053c72934936265575501727'),
  (93, 'Инга Мельник', 'guest93@example.com', '+79001000093', '7d70ad2b4bafb12a:c45f0f9e7fad5ea8cd86ec50defbecf35392492aa6b0771a2bc8dcdb442dfc7f'),
  (94, 'Степан Власов', 'guest94@example.com', '+79001000094', '7a98179c3fd10051:083b89206d4cd5fd5aa3a6a2a88a589cdded4467b9cabe774d8a0023a7d57bc8'),
  (95, 'Юлия Тарасова', 'guest95@example.com', '+79001000095', 'dd9f2b486a7b8c1c:0c1ec50268bd01b8fcdcf082a6fb42f809ae285ff8e0b9be9ee5b55690ad9576'),
  (96, 'Глеб Осипов', 'guest96@example.com', '+79001000096', '93b605f5c20b9630:d7557ce0da579a18395153fd251c7171a2f3558e6aba097780a60f08334b2b32'),
  (97, 'Ольга Белова', 'guest97@example.com', '+79001000097', '28160202a47ce113:a748ad7ee288e286868ba79a63b1bc6b316dfaf9ac46bac6d9419db7d9d45803'),
  (98, 'Игорь Лунёв', 'guest98@example.com', '+79001000098', '5a380f93bd67d26a:6ef5d4f318872d3f8bcec27c81fc0c529b1017bd1f2a8b3216fe40befac698a6'),
  (99, 'Марина Седых', 'guest99@example.com', '+79001000099', '7c2689dcd3d76d22:aa951211b8894b876b382390aa8ddf596e13825f2970c9ae7b48f6e77b084e5f'),
  (100, 'Павел Корнеев', 'guest100@example.com', '+79001000100', 'ca38e5a5e99e9510:a8b7c4ff0a306f7a4ce7ae8c11ba48a3bae7a065b627ef4f1dfa8e9b7781a705'),
  (101, 'Лидия О''Нил', 'guest101@example.com', '+79001000101', '27e3bfadd3a398fb:ee8bc94bd0aaaeb6a86ef91f168bae7a028597bed11093d074c9a070c1df9b38'),
  (102, 'Денис Фомин', 'guest102@example.com', '+79001000102', '1050df8f5c97b588:1c8a3cb18e0fbfb674bff71f388b0a90bb35dfa4786c6929d97e8b13b7f09139'),
  (103, 'Алла Гринь', 'guest103@example.com', '+79001000103', '79d9103a7ef6f062:d277a6ca0bd204f203d9e609b02f658c7233ff5e6e4aff84535a7625094a0b95'),
  (104, 'Роман Яшин', 'guest104@example.com', '+79001000104', 'f79a37b6536a6b81:7f284fc550eb76171bf8c22fec6a0808bcbf5a53628f7dcda04766312e454545'),
  (105, 'Инга Мельник', 'guest105@example.com', '+79001000105', '048a916e2e46d5b7:2f4e4cacdbfe1ab4a5a0fc7b5f2add2a5a912b9e62b59dc3fdccc3f6446bd0bf'),
  (106, 'Степан Власов', 'guest106@example.com', '+79001000106', '965205f2cd7e0a0e:c4129608a37213cc67554479fb8c714b991e95b54fa12d272cf24d67e85d63e0'),
  (107, 'Юлия Тарасова', 'guest107@example.com', '+79001000107', '9a6bc6f42f8b1b2e:4090d4732e7420dff7e9910f4d2812d4099232297cb869062f153497c209cdb0'),
  (108, 'Глеб Осипов', 'guest108@example.com', '+79001000108', '5407c359b9ae0036:99b95a48486a2453f7955ba96688fd8db4a4d9af9e1d18b890f10ed34d289cf9'),
  (109, 'Ольга Белова', 'guest109@example.com', '+79001000109', 'f2680bcfe3a0eaca:5f02c53c84a8f79125a3d0f2e39cc15b1bb516e3af41f197d2e6ddf59db9027c'),
  (110, 'Игорь Лунёв', 'guest110@example.com', '+79001000110', 'ca59b1da77fa80cf:6025f98623cd74528c8a4b2003c4d2e35c3a9d5e018b4c7cc4849b95cd36bbd7'),
  (111, 'Марина Седых', 'guest111@example.com', '+79001000111', 'a39c91ef110e5c46:cc7fe77f07c44c8b4e23bcf9ce8f5f25b2780463cbaa87bfda510160b4fdffb3'),
  (112, 'Павел Корнеев', 'guest112@example.com', '+79001000112', '33f5c8edd3935896:fc3f843ab187546777deee45b66ea45be1eeea70e0a734b5e2ac3fe773860ab5'),
  (113, 'Лидия О''Нил', 'guest113@example.com', '+79001000113', '77f2c259dc69689f:aaf935d8c169e8c0ac416ab80e70f9630ef5bffde0914fbc5a7e58a30f1f2caf'),
  (114, 'Денис Фомин', 'guest114@example.com', '+79001000114', '68f1da3ff6c0cdd2:ee6afacee72cce74e134cd7392ac4d956e0c453f3584a21429d6d278fceffa73'),
  (115, 'Алла Гринь', 'guest115@example.com', '+79001000115', 'eb6f97431f1cf346:ad9083792f7381a9f0b1ad8a6dd34ff4b883c3e9b66c7db14b15cbc208eedb16'),
  (116, 'Роман Яшин', 'guest116@example.com', '+79001000116', '8da285dce8b2fe10:d259d1e8ecba7cf421f2ab8f9fa3ad35a257b7bf0b504e715f2cf1eeaa966556'),
  (117, 'Инга Мельник', 'guest117@example.com', '+79001000117', 'e89198758786e80c:d4f7048becbfe21ba72dbc29533c982b58abed71c6f55516a8fef12728f0d7f9'),
  (118, 'Степан Власов', 'guest118@example.com', '+79001000118', 'cf56ffb09015347d:bb610ad445f282f84d7abe23c880fc6c2cf204bf6a2aad4d267e1e6d13dba95b'),
  (119, 'Юлия Тарасова', 'guest119@example.com', '+79001000119', 'e4bde58a6018060f:588dc41fb763be263d130f8c8502299fe69ccd5d967806a84ed5d79d8e21be3b'),
  (120, 'Глеб Осипов', 'guest120@example.com', '+79001000120', 'efa96d7bba3814cc:4953da8e51b8b640aabcedac45ad375ceebf220fc935d92d9a5365307df0944c'),
  (121, 'Ольга Белова', 'guest121@example.com', '+79001000121', '8e6225952873d0a9:581ed3af15c103c7504e5f56f3dce1e99372a9e6ac87464ea3c8597881c6cefd'),
  (122, 'Игорь Лунёв', 'guest122@example.com', '+79001000122', '7181a01d37526f19:798cea9f4bc4a5097d02c6cf1bfaf681df0ab7a306f5c4188abbd511cd5e541a'),
  (123, 'Марина Седых', 'guest123@example.com', '+79001000123', 'c2fc6c6adf8ba0f5:e1a61893a5325c9b34debc70b4c7579ba2f980a705a3d3a71d0170ecbd718808'),
  (124, 'Павел Корнеев', 'guest124@example.com', '+79001000124', '6254b82716a9ebc2:e68bb44dc11c31b7bf38ebd25982c61e2d59953a24feb934def4da18cd282943'),
  (125, 'Лидия О''Нил', 'guest125@example.com', '+79001000125', '6d2370be46275e67:1956ebb882809cc60488b689d5d922852212360c053145bbaecc7af9285437b6'),
  (126, 'Денис Фомин', 'guest126@example.com', '+79001000126', 'd46c026785d2aad3:4f9fd9ff081f67ff030b8834ccb65f65e6c74b36d5f0850b798221d2dccf97b6'),
  (127, 'Алла Гринь', 'guest127@example.com', '+79001000127', '8b40163cff673cbd:d0b756e95900ddbdebd393b40da2b462daa86614945b7c140a0863a93d8edce4'),
  (128, 'Роман Яшин', 'guest128@example.com', '+79001000128', 'a27ecb21591f75cf:f8a68a503cb7c2dbfef5a80aa5d4e94bde35ec29670bfa572804d767fcad873a'),
  (129, 'Инга Мельник', 'guest129@example.com', '+79001000129', '8dafd78e9cb397f2:95cdefb089cbfb779acde4b16042f959160b585f171e7ebd332d97609c10e5a7'),
  (130, 'Степан Власов', 'guest130@example.com', '+79001000130', '763d803682a9b0bb:8577cc922189b4079af01976f85e68ec09b7549e92e9cd24e37af61d8e68a25e'),
  (131, 'Юлия Тарасова', 'guest131@example.com', '+79001000131', '0ddbecbfb306c619:eb5aec83e1c5174b3c1fbad47588ec44cd2a72a73bd2b2593bf5d939830c3870'),
  (132, 'Глеб Осипов', 'guest132@example.com', '+79001000132', '99aefc954878d487:9172e395c7276bdc4625a51f8cfe445b809ad56720dc8eec14b5782003d74674'),
  (133, 'Ольга Белова', 'guest133@example.com', '+79001000133', '1cd1c0d812a1f3e1:9a14744908b4875aeb0bd3052f803ef09003db3aceb58a43fe51329e2ff2bd83'),
  (134, 'Игорь Лунёв', 'guest134@example.com', '+79001000134', '0c113c64f70ed5e2:cf4c70c4aa86caaa3ca21150548b033fa860177ed45b1ce62fe2bd51aa415870'),
  (135, 'Марина Седых', 'guest135@example.com', '+79001000135', '488b675ad2c262df:2b889c06790ce28a99b73a7688e78a09d3d6a132db3a2fe7033ed3e1b7430c02'),
  (136, 'Павел Корнеев', 'guest136@example.com', '+79001000136', '6a9ba15a19b936c6:644ef33e54337ae8717cf8c77919f05f7cd8ac8a4dbd9182409e145da0ac3c55'),
  (137, 'Лидия О''Нил', 'guest137@example.com', '+79001000137', '4c53c11d1824f02b:d462232693d4fae83e4e1e50dba2aaa15927c108a444e0403c9673c59ec0d9d2'),
  (138, 'Денис Фомин', 'guest138@example.com', '+79001000138', 'f1205ca809b406ed:6f3aebd3752b2dc6cabc87d8c82157ccf88b9c8d2837ace0e1df759d9f052e1c'),
  (139, 'Алла Гринь', 'guest139@example.com', '+79001000139', '6b1581c124f3128d:10128f70e216556911d41f6c4b8d3b54c7cd67a281b56dd3e9d3922b01397a59'),
  (140, 'Роман Яшин', 'guest140@example.com', '+79001000140', '35ad3e26c6292e6c:7a52422206033484d65ca97854cbc96e230d476f1c5a96e36039539d84ab97d7'),
  (141, 'Инга Мельник', 'guest141@example.com', '+79001000141', 'c854b5ac63dc2d54:ea9c66aa93100ccd410c6e556f1b4491aee8a1d8d712a478d7c060b7fd0ee52d'),
  (142, 'Степан Власов', 'guest142@example.com', '+79001000142', 'd08139f018777b9a:1c855556567461fb96601b32cbf24845c8a75cd57f8403357ee9302696aabed0'),
  (143, 'Юлия Тарасова', 'guest143@example.com', '+79001000143', '419858ea1df061e1:c0d4f332efd0500bb7f6fbea3777877a7055a416a4f37c4afbf72791b05cd2e8'),
  (144, 'Глеб Осипов', 'guest144@example.com', '+79001000144', '37bb550b0ae1be11:336e2ecba7b231b9819ce41fc5349c7e0969b9e43331ae4f8aa770596dbd74b0'),
  (145, 'Ольга Белова', 'guest145@example.com', '+79001000145', 'd5437fdc45116766:a0bd5aa86d6c90baa6a58fec51ef096f08de33a4b694c0dcbcc51c0d7ead0a9e'),
  (146, 'Игорь Лунёв', 'guest146@example.com', '+79001000146', '7af2cbe0c40b98ae:90e97882a17c5aabe99bd32dfd6796667eaf5707740f6d7a0a0316e8bb3dcaf8'),
  (147, 'Марина Седых', 'guest147@example.com', '+79001000147', '3f1921a54454342f:8f4f3e75288abfe4ba63b8672160acd180128f0d517cbb8a2e93391ca8347fb1'),
  (148, 'Павел Корнеев', 'guest148@example.com', '+79001000148', '9fe48e078c3b630a:a0526f1af9644f9c97f16eaad3237f612e6b305799d861621b5440bd16edfe58'),
  (149, 'Лидия О''Нил', 'guest149@example.com', '+79001000149', 'cb677a38f610429e:f481991505e7afa4aae0295c2ed29b5dc33f5d8db422ce62e38e2862e81a357d'),
  (150, 'Денис Фомин', 'guest150@example.com', '+79001000150', 'd019f266e2cf3b0a:b23e8aa04030638804e90a0fdee595d39da044793171ae0e1376a8af77f55142'),
  (151, 'Алла Гринь', 'guest151@example.com', '+79001000151', '266f187c410d2d7c:669eac60f871a52f22250dc9ee74d175890743e1bf60c05783b1dce50e342818'),
  (152, 'Роман Яшин', 'guest152@example.com', '+79001000152', 'bd51cf9978ab11e0:e90ec7e415371b84c0b60b06592028538e92856ba2937849538136fac383a3ae'),
  (153, 'Инга Мельник', 'guest153@example.com', '+79001000153', '98977e83844245d8:1c48c604d0ba4f2c6935f918299b3b2a100d276a8565b9a6813f271d09f12704'),
  (154, 'Степан Власов', 'guest154@example.com', '+79001000154', '2e11ae637a1e1c6c:4f89d0ebd70768c51aedf9ce51dddfd83d5172516e8b2d30dc56c849449d3197'),
  (155, 'Юлия Тарасова', 'guest155@example.com', '+79001000155', 'd21d83fd13755467:4adf79976fcd8933ac2f58f5d4e8d65bef2514a2b5eaf76c5c2f7671d3c3c850'),
  (156, 'Глеб Осипов', 'guest156@example.com', '+79001000156', '3cb22e79e67c535b:faec52f0de636d75779c84b8278caaae2fcfc49df23cab8d7d36ba39f2032c5c'),
  (157, 'Ольга Белова', 'guest157@example.com', '+79001000157', '6c58a54f4c4f9228:2f5d69ae85a3f05100db533d87469a06079c51dfeaa9cba365bfea5be7b154c6'),
  (158, 'Игорь Лунёв', 'guest158@example.com', '+79001000158', 'b54dffc70f4a261d:b6d2f6d2a31b57fafb9c5b04d7b3368d5f516993fee9378d0839478ac564f774'),
  (159, 'Марина Седых', 'guest159@example.com', '+79001000159', 'c6fc130a5e828749:34bd1e634120935ad528faa162224f9970a14b642441d49b07fa68bd5ae3f1b5'),
  (160, 'Павел Корнеев', 'guest160@example.com', '+79001000160', 'b2e626de5f58485d:cbd1d1de5c9d47ca51c9068fe21ff4e472a07ebdf2de3c64d2a0b99bb76d457c'),
  (161, 'Лидия О''Нил', 'guest161@example.com', '+79001000161', '0f9e789d58a20a27:4d3beee0d666aa8669b410da83f2d82f5ab6470617fe1593965a9559ae09d243'),
  (162, 'Денис Фомин', 'guest162@example.com', '+79001000162', '7f86b9cef7c025e6:1675039d059f063cd7fa5a95064e3d6224f97228c2300cb8391f55a7f8d9a1db'),
  (163, 'Алла Гринь', 'guest163@example.com', '+79001000163', 'd687634e316c5383:176cc324aa36b5b416414816f51c010cce104f27f278243577c6c335246ccdaa'),
  (164, 'Роман Яшин', 'guest164@example.com', '+79001000164', '18755be4db1e53c2:c862f491393283297194fe9068e491b723ae7d4c3233a823cd734177d957616b'),
  (165, 'Инга Мельник', 'guest165@example.com', '+79001000165', '2aca29fefb4ab962:39537035d1a5feedeabd5b10ba3148e8e46d27ae5c4d350473413d184f12f93e'),
  (166, 'Степан Власов', 'guest166@example.com', '+79001000166', '9545271d8cc9ced4:a22799968c8de2ebd6a5d5b29b0faf5c5b98074aa98c02d690a7ba39b1b2c636'),
  (167, 'Юлия Тарасова', 'guest167@example.com', '+79001000167', 'e2919869a51cd62f:07cfa0510f37907f22e403d0db1f61489df158440d94cf9295bb7d43d41b10fa'),
  (168, 'Глеб Осипов', 'guest168@example.com', '+79001000168', '580d13f0530b173b:f08bfdd27c1780374a7b451732f8636a49184565165cefe50da73057c92a26f6'),
  (169, 'Ольга Белова', 'guest169@example.com', '+79001000169', '98d23c51f727b2fc:6ae92f6a1d16a8a0593bd11797e07356db6594d36fbcef1471bb2c91d4207cfe'),
  (170, 'Игорь Лунёв', 'guest170@example.com', '+79001000170', 'e9d95e74197baac4:b02d2b350eeb78bffcd34d264da4f4e2d42ba31b4017be10d9348d876a983842'),
  (171, 'Марина Седых', 'guest171@example.com', '+79001000171', 'dfdf811def29e4dd:cf601219676f6e5d7b55baf0acb6aeef3fed9b1dfeabd951440689e84562015f'),
  (172, 'Павел Корнеев', 'guest172@example.com', '+79001000172', 'f6956385a1754d12:46dafefe1f87fa08b37fddd17f00889ca64026b44514a3e32d7426188abc41f9'),
  (173, 'Лидия О''Нил', 'guest173@example.com', '+79001000173', 'fae9b9d17d4f31da:d018ad7142106d5d527a5f39ed65f950bb0403911e64109f4f971e36c8e5a4e1'),
  (174, 'Денис Фомин', 'guest174@example.com', '+79001000174', 'e2815d5bd13b8dcd:6a54aadb9c14fb15af55e8b34a126e39fb4247141d0cdb19f96056bdd8372fc2'),
  (175, 'Алла Гринь', 'guest175@example.com', '+79001000175', '6ba8e814172b7e96:8964e36ecdb20926ceb268537060252f94e3554d0943926efebde809e3af74ff'),
  (176, 'Роман Яшин', 'guest176@example.com', '+79001000176', '0c515c77e4248f6c:786866ab84f8e117d2be1aa04ddbacfdb9af56fd0c4e802a8f6dd805a436e533'),
  (177, 'Инга Мельник', 'guest177@example.com', '+79001000177', '89ede5eb5d1fc0ac:ea7127aefe84333a2da19b3b8ab7ba1bdd36aa6bb1eb7772db4c987cf1c9e398'),
  (178, 'Степан Власов', 'guest178@example.com', '+79001000178', '0a30a37d917467ea:d4fb2eb06002ed50c4be7decb798b5713e39e864f34fc934bbdfe4816bb4651b'),
  (179, 'Юлия Тарасова', 'guest179@example.com', '+79001000179', '51e5202ea80bc90d:7bc3556be55a2a97c52d5ceaa9e893a1f03457a09de90ba142d5c5d580ce981b'),
  (180, 'Глеб Осипов', 'guest180@example.com', '+79001000180', 'a7c40c5f19e585a1:8220eb7708950b2274514f2edf24be1fa07764daf49f33835b9fb8ce326bfcc5'),
  (181, 'Ольга Белова', 'guest181@example.com', '+79001000181', 'dfea763dfc918a09:c2548cd9d5b652c878069ecf41e7ab90111f105657b06680a2dbe6290d30af7c'),
  (182, 'Игорь Лунёв', 'guest182@example.com', '+79001000182', '430f40116abb27c0:3656bd6ffc8a88d2e7168b48c9225cf56b2f391a66b6f5d333a18bcfc01ce5a4'),
  (183, 'Марина Седых', 'guest183@example.com', '+79001000183', '421df96ce9366c6b:5f9ee01d07b84ca15d3e9257e7fcfa3a1fe972c68183174c1dc7aa28ea28b563'),
  (184, 'Павел Корнеев', 'guest184@example.com', '+79001000184', '017afe6c51b94197:4f0a6f36e9ac9c14f4225c2e82c98b97aa20e7376a88eefcf103e5026caa51a8'),
  (185, 'Лидия О''Нил', 'guest185@example.com', '+79001000185', '57c88d0b82765601:aefbb616312425eecce7e8377d3770d7b313cf406c264da4c9a304a38836fe8d'),
  (186, 'Денис Фомин', 'guest186@example.com', '+79001000186', 'c9e799d47dfa0c40:5e19e1bf67a5752ca5787d042015b395817b71a7cdb836eb056ce3acf16bf769'),
  (187, 'Алла Гринь', 'guest187@example.com', '+79001000187', 'ec2a0fc6751ec6b1:4b8bba4ae3a94ffa6e6ac026104d5452e56d3f419625c418d1743ab21fc8f650'),
  (188, 'Роман Яшин', 'guest188@example.com', '+79001000188', 'f58ad7ca1f90a9b5:eeeed682037b9f3ee109cef7b49afa1696a9643db44f9f34ff563d3e226c1558'),
  (189, 'Инга Мельник', 'guest189@example.com', '+79001000189', '40f3b857902e6b9b:8483c613db0cbb0a1029d0eb1089cfc855119eef3fa2034b68108cc2b8b5d5a2'),
  (190, 'Степан Власов', 'guest190@example.com', '+79001000190', 'fecdc06ab95c9289:a153cacbd72ca58144f0bb73b3f36a56696eaf683008dd44817ff1148293f572'),
  (191, 'Юлия Тарасова', 'guest191@example.com', '+79001000191', '0b4ca6c40f0e03c4:b2ee2e555f52854f408fa988994ad9e109767718bbdca86b76876ac02c83aad8'),
  (192, 'Глеб Осипов', 'guest192@example.com', '+79001000192', 'b2037c38b9bf4935:25c94e9052f7ac1decebf58cd34b6f0fb7a12a3b0ab17e45a471d49a721089b5'),
  (193, 'Ольга Белова', 'guest193@example.com', '+79001000193', 'bc79a8d9b46b8aaf:175435c1cc3358752573cab48eea97aaa6f7ce01612041ec7213eadff8730e8e'),
  (194, 'Игорь Лунёв', 'guest194@example.com', '+79001000194', '001c3d34cadd9598:6049104f0e942d4688bc96f178ef1f192c143a912ab7591a293b157f8ddb725c'),
  (195, 'Марина Седых', 'guest195@example.com', '+79001000195', 'a12872c3bdfa52bc:674c143a5792816109c0d620d5d9568c1a718aeeab95b51aff6ec7a8f791d1a8'),
  (196, 'Павел Корнеев', 'guest196@example.com', '+79001000196', '51a0a59c6c9bb6f8:8ca629ac8639aaa9576fec589a4e0a5d248e3b8790bf2f10788ccf2cf873daea'),
  (197, 'Лидия О''Нил', 'guest197@example.com', '+79001000197', '3ce5217b179492bd:9d4d07cd0efb9f449bf1f541d56a04e506006087c6158e74af3478160581198c'),
  (198, 'Денис Фомин', 'guest198@example.com', '+79001000198', 'ccb48fe5bf8b2bf3:6c56de4298aea6f27d8e4ac47f6046666c4d095e7af3cce00ecbcb35df480ebe'),
  (199, 'Алла Гринь', 'guest199@example.com', '+79001000199', '89bf1f916b2cc31d:ae26584f63cb887ab6f05a72801934b75ee25ceb3a0568592aae05021a199aa0'),
  (200, 'Роман Яшин', 'guest200@example.com', '+79001000200', 'cd2778ae1247e610:c909942e6a49d5b5f9c0adf9f38752fb22cdfda217d2128719dbc14399eac706');

CREATE TABLE sessions (
  id text PRIMARY KEY,
  person_id integer NOT NULL REFERENCES people,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON sessions (person_id);

-- Коды из SMS: у номера не больше одного живого.
CREATE TABLE codes (
  phone text PRIMARY KEY,
  code text NOT NULL,
  tries integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Журнал трат на сообщения.
CREATE TABLE sms_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  phone text NOT NULL,
  rubles integer NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON sms_log (sent_at);

-- Знакомые браузеры, коды из писем и ссылки на календарь (урок 4-2). Вместо секретов — их отпечатки.
CREATE TABLE devices (
  id text PRIMARY KEY,
  person_id integer NOT NULL REFERENCES people,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE login_codes (
  person_id integer PRIMARY KEY REFERENCES people,
  code text NOT NULL,
  tries integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE feeds (
  id text PRIMARY KEY,
  person_id integer NOT NULL REFERENCES people,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE stays (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  person_id integer NOT NULL REFERENCES people,
  city text NOT NULL,
  day date NOT NULL
);
INSERT INTO stays (person_id, city, day)
SELECT 1 + n % 200, (ARRAY['Сочи', 'Казань', 'Калининград', 'Пермь'])[1 + n % 4], date '2032-07-10' + n % 60
FROM generate_series(0, 599) AS n;

-- Квартиры, брони и сообщения хозяину (урок 4-3). Адрес, код от двери и телефон хозяина — для того, кто заплатил.
CREATE TABLE flats (
  id integer PRIMARY KEY,
  owner_id integer NOT NULL REFERENCES people,
  title text NOT NULL,
  city text NOT NULL,
  price integer NOT NULL,
  about text NOT NULL,
  address text NOT NULL,
  door text NOT NULL
);
INSERT INTO flats
SELECT n, CASE n WHEN 8 THEN 2 ELSE 100 + n END,
  (ARRAY['Студия у моря', 'Двушка с балконом', 'Комната во дворике', 'Квартира под крышей', 'Дом с печкой'])[1 + n % 5],
  (ARRAY['Сочи', 'Казань', 'Калининград', 'Пермь'])[1 + n % 4],
  (ARRAY[3000, 4800, 6500, 9000, 12000, 20000])[1 + (n + 4) % 6],
  'Тихий двор, чайник, вид из окна номер ' || n,
  'Приморская улица, ' || n || ', квартира ' || n + 11,
  'код ' || 4400 + n * 13
FROM generate_series(1, 40) AS n;
CREATE TABLE bookings (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  flat_id integer NOT NULL REFERENCES flats,
  person_id integer NOT NULL REFERENCES people,
  day date NOT NULL,
  price integer NOT NULL,
  -- new — ждёт оплаты, paid — оплачена, done — гость пожил и уехал, cancelled — отменена.
  status text NOT NULL DEFAULT 'new',
  -- «Приведи друга» (урок 4-6): кто пригласил, скидка гостю, бонус пригласившему и сколько гость заплатил.
  inviter_id integer REFERENCES people,
  gift integer NOT NULL DEFAULT 0,
  bonus integer NOT NULL DEFAULT 0,
  paid integer NOT NULL DEFAULT 0
);
INSERT INTO bookings (flat_id, person_id, day, price, status) VALUES
  (8, 1, '2032-07-17', 3000, 'paid'), (8, 5, '2032-07-24', 3000, 'new'), (8, 30, '2032-07-20', 3000, 'cancelled');
CREATE TABLE messages (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  flat_id integer NOT NULL REFERENCES flats,
  person_id integer NOT NULL REFERENCES people,
  text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Командировки (урок 4-5). Две компании: банк «Отрог» и «Линза». subject — номер человека у того, кто его проверил при входе.
CREATE TABLE companies (
  id integer PRIMARY KEY,
  name text NOT NULL,
  -- Как компания подписывается, когда ручается за своего сотрудника.
  issuer text NOT NULL UNIQUE,
  -- До какой суммы поездку согласует руководитель отдела. Дороже — финансовый директор.
  trip_limit integer NOT NULL
);
INSERT INTO companies VALUES
  (1, 'Банк «Отрог»', 'https://login.otrog.example', 50000), (2, '«Линза»', 'https://login.linza.example', 20000);
CREATE TABLE staff (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id integer NOT NULL REFERENCES companies,
  subject text NOT NULL,
  name text NOT NULL,
  email text NOT NULL,
  department text NOT NULL,
  -- employee — сотрудник, approver — руководитель отдела, finance — финансовый директор.
  role text NOT NULL DEFAULT 'employee',
  UNIQUE (company_id, subject)
);
INSERT INTO staff (company_id, subject, name, email, department, role) VALUES
  (1, '2201', 'Регина Ким', 'r.kim@otrog.example', 'розница', 'approver'),
  (1, '3107', 'Борис Лапин', 'b.lapin@otrog.example', 'розница', 'employee'),
  (1, '3318', 'Анна Котова', 'a.kotova@otrog.example', 'розница', 'employee'),
  (1, '1002', 'Вера Гай', 'v.gai@otrog.example', 'правление', 'finance'),
  (1, '2202', 'Тимур Асланов', 't.aslanov@otrog.example', 'ипотека', 'approver'),
  (1, '3240', 'Нина Орлова', 'n.orlova@otrog.example', 'ипотека', 'employee'),
  (2, '9052', 'Роза Миронова', 'r.mironova@linza.example', 'продажи', 'employee'),
  (2, '1002', 'Глеб Чиж', 'g.chizh@linza.example', 'правление', 'finance');
INSERT INTO staff (company_id, subject, name, email, department)
SELECT 1, (4000 + n)::text, 'Сотрудник ' || n, 's' || n || '@otrog.example',
  (ARRAY['розница', 'ипотека', 'карты', 'касса', 'охрана', 'право', 'кадры', 'правление'])[1 + n % 8]
FROM generate_series(1, 32) AS n;
UPDATE staff SET name = 'Дарья Лис', email = 'd.lis@otrog.example' WHERE subject = '4008';
CREATE TABLE staff_sessions (
  id text PRIMARY KEY,
  staff_id integer NOT NULL REFERENCES staff
);
CREATE TABLE trips (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id integer NOT NULL REFERENCES companies,
  staff_id integer NOT NULL REFERENCES staff,
  -- Отдел, который платит: каким он был в день заказа.
  department text NOT NULL,
  city text NOT NULL,
  starts date NOT NULL,
  ends date NOT NULL,
  cost integer NOT NULL,
  -- waiting — ждёт согласования, approved — согласована, cancelled — отменена.
  status text NOT NULL DEFAULT 'waiting'
);
INSERT INTO trips (company_id, staff_id, department, city, starts, ends, cost, status)
SELECT s.company_id, s.id, s.department,
  (ARRAY['Казань', 'Пермь', 'Сочи', 'Калининград'])[1 + (s.id + k) % 4],
  date '2032-02-02' + k * 14 + s.id % 7, date '2032-02-04' + k * 14 + s.id % 7, 9000 + (s.id * 37 + k * 11) % 30 * 1000, 'approved'
FROM staff s, generate_series(0, 7) AS k;
-- Анна Котова (3318) уволилась в январе: все её поездки — в прошлом году.
UPDATE trips SET starts = starts - 154, ends = ends - 154 WHERE staff_id = (SELECT id FROM staff WHERE subject = '3318');
-- Готовые файлы. Кто заказал, пока никто не записывает.
CREATE TABLE exports (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id integer NOT NULL REFERENCES companies,
  staff_id integer REFERENCES staff,
  file text
);

-- «Приведи друга» (урок 4-6).
CREATE TABLE invites (
  code text PRIMARY KEY,
  person_id integer NOT NULL REFERENCES people,
  email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON invites (person_id);
-- Сколько рублей отдали на подарки и сколько всего можно.
CREATE TABLE promo (
  id integer PRIMARY KEY,
  total integer NOT NULL,
  spent integer NOT NULL DEFAULT 0
);
INSERT INTO promo VALUES (1, 300000);
