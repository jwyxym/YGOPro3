use super::*;
use super::game::*;
use ygopro_lflist_reader::LFList;
use parking_lot::MappedRwLockReadGuard;

pub type SystemReadGuard = MappedRwLockReadGuard<'static, System>;

pub async fn pic (deck: Vec<u32>) -> Result<(Vec<(u32, String)>, Vec<(u32, Vec<u8>)>), Error> {
	let game: &RwLock<Game> = GAME.get().ok_or(anyhow!("get game error"))?;
	let mut game: RwLockWriteGuard<'_, Game> = game.write();
	let mut buffer: BTreeMap<u32, Vec<u8>> = BTreeMap::new();
	let mut path: BTreeMap<u32, String> = BTreeMap::new();
	for pack in game.pack.values_mut() {
		if !pack.on {
			continue;
		}
		for (k, v) in pack.pics.content() {
			if !deck.contains(k)
				|| path.contains_key(k)
				|| buffer.contains_key(k) {
				continue;
			}
			match v {
				PicContent::ZipFile(v) => {
					if let Some(archive) = pack.archive.as_mut() {
						let mut content: Vec<u8> = Vec::new();
						if let Ok(mut file) = archive.by_index(*v)
							&& file.read_to_end(&mut content).is_ok()
						{
							buffer.insert(*k, content);
						}
					}
				}
				PicContent::Path(v) => {
					path.insert(*k, v.clone());
				}
			}
		}
	}
	let buffer: Vec<(u32, Vec<u8>)> = buffer.into_iter().collect();
	let path: Vec<(u32, String)> = path.into_iter().collect();
	Ok((path, buffer))
}

macro_rules! script_reader {
	($name:ident, $content:ty, $archive_read:ident, $path_read:path) => {
		pub fn $name (key: &str) -> Result<$content, Error> {
			let game: &RwLock<Game> = GAME.get().ok_or(anyhow!("get game error"))?;
			let mut game: RwLockWriteGuard<'_, Game> = game.write();
			let mut content: $content = Default::default();
			for pack in game.pack.values_mut() {
				if pack.on
					&& let Some(index) = pack.scripts.get(key)
					&& let Some(archive) = pack.archive.as_mut()
					&& let Ok(mut file) = archive.by_index(*index) {
					file.$archive_read(&mut content)?;
					break;
				}
			}
			if !content.is_empty() {
				return Ok(content);
			}
			let path: &PathBuf = PATH.get().ok_or_else(|| anyhow!("get path error"))?;
			[
				path.join("expansions").join("script").join(key),
				path.join("script").join(key)
			]
			.into_iter()
			.find_map(|path| $path_read(path).ok())
			.ok_or_else(|| anyhow!("cannot find script"))
		}
	};
}

script_reader!(script_string, String, read_to_string, std::fs::read_to_string);
script_reader!(script, Vec<u8>, read_to_end, std::fs::read);

pub async fn sound () -> Result<Vec<(String, String)>, Error> {
	let game: &RwLock<Game> = GAME.get().ok_or(anyhow!(""))?;
	let game: RwLockReadGuard<'_, Game> = game.read();
	Ok(game.sound.to_array().into_iter()
		.map(|(key, value): (&String, &String)| -> (String, String) {
			(key.clone(), value.clone())
		})
		.collect())
}

pub async fn textures () -> Result<Textures, Error> {
	let game: &RwLock<Game> = GAME.get().ok_or(anyhow!(""))?;
	let game: RwLockReadGuard<'_, Game> = game.read();
	let path: &PathBuf = PATH.get().ok_or(anyhow!("get path error"))?;
	Ok(game.resource.to_array(&path.join("textures")))
}

pub async fn cards () -> Result<Vec<Card>, Error> {
	let game: &RwLock<Game> = GAME.get().ok_or(anyhow!(""))?;
	let game: RwLockReadGuard<'_, Game> = game.read();
	let mut cards: BTreeMap<u32, Card> = BTreeMap::new();
	game.pack
		.values()
		.for_each(|pack: &GamePack| {
			pack.db.content().into_iter().for_each(|(k, v)| {
				if pack.on && !cards.contains_key(k) {
					cards.insert(*k, v.clone());
				}
			});
		});
	Ok(cards.into_values().collect())
}

pub fn cards_ptr<T> (
	callback: impl FnOnce(Vec<&Card>) -> Result<T, Error>
) -> Result<T, Error> {
	let game: &RwLock<Game> = GAME.get().ok_or(anyhow!("get game error"))?;
	let game: RwLockReadGuard<'_, Game> = game.read();
	let mut cards: BTreeMap<u32, &Card> = BTreeMap::new();

	for pack in game.pack.values() {
		if !pack.on {
			continue;
		}
		for (k, v) in pack.db.content() {
			cards.entry(*k).or_insert(v);
		}
	}

	callback(cards.into_values().collect())
}

pub async fn system () -> Result<SystemReadGuard, Error> {
	let game: &'static RwLock<Game> = GAME.get().ok_or(anyhow!("get game error"))?;
	let game: RwLockReadGuard<'static, Game> = game.read();
	Ok(RwLockReadGuard::map(game, |game: &Game| -> &System {
		&game.system
	}))
}

pub async fn server () -> Result<Vec<(String, String)>, Error> {
	let game: &RwLock<Game> = GAME.get().ok_or(anyhow!(""))?;
	let game: RwLockReadGuard<'_, Game> = game.read();
	let mut servers: IndexMap<String, String> = IndexMap::new();
	game.pack
		.values()
		.filter(|pack: &&GamePack| pack.on)
		.rev()
		.for_each(|pack: &GamePack| {
			pack.server.content().into_iter().for_each(|(k, v)| {
				servers.insert(String::from(k), String::from(v));
			});
		});
	Ok(servers.into_iter().collect())
}

pub async fn lflist () -> Result<Vec<LFList>, Error> {
	let game: &RwLock<Game> = GAME.get().ok_or(anyhow!(""))?;
	let game: RwLockReadGuard<'_, Game> = game.read();
	let mut lflists: IndexMap<&str, LFList> = IndexMap::new();
	game.pack
		.values()
		.filter(|pack: &&GamePack| pack.on)
		.for_each(|pack: &GamePack| {
			let list: &IndexMap<String, LFList> = pack.lflist.content();
			for (k, v) in list {
				lflists.insert(k, v.clone());
			}
		});
	Ok(lflists.into_values().collect())
}

pub async fn strings () -> Result<(Vec<(u32, String)>, Vec<(u32, String)>, Vec<(u32, String)>, Vec<(u32, String)>), Error> {
	let game: &RwLock<Game> = GAME.get().ok_or(anyhow!(""))?;
	let game: RwLockReadGuard<'_, Game> = game.read();
	let mut system: BTreeMap<u32, String> = BTreeMap::new();
	let mut victory: BTreeMap<u32, String> = BTreeMap::new();
	let mut counter: BTreeMap<u32, String> = BTreeMap::new();
	let mut setname: BTreeMap<u32, String> = BTreeMap::new();
	game.pack
		.values()
		.filter(|pack: &&GamePack| pack.on)
		.rev()
		.for_each(|pack: &GamePack| {
			pack.strings.system().into_iter().for_each(|(k, v)| {
				system.insert(*k, String::from(v));
			});
			pack.strings.victory().into_iter().for_each(|(k, v)| {
				victory.insert(*k, String::from(v));
			});
			pack.strings.counter().into_iter().for_each(|(k, v)| {
				counter.insert(*k, String::from(v));
			});
			pack.strings.setname().into_iter().for_each(|(k, v)| {
				setname.insert(*k, String::from(v));
			});
		});
	Ok((
		system.into_iter().collect(),
		victory.into_iter().collect(),
		counter.into_iter().collect(),
		setname.into_iter().collect()
	))
}

pub async fn info () -> Result<(
	Vec<(u32, String)>,
	Vec<(u32, String)>,
	Vec<(u32, String)>,
	Vec<(u32, String)>,
	Vec<(u32, String)>,
	Vec<(u32, String)>
), Error> {
	let game: &RwLock<Game> = GAME.get().ok_or(anyhow!(""))?;
	let game: RwLockReadGuard<'_, Game> = game.read();
	let pack: &GamePack = game.pack.get("./").ok_or(anyhow!(""))?;
	Ok(pack
		.card_info
		.to_array())
}

pub async fn room () -> Result<Vec<(String, String)>, Error> {
	let game: &RwLock<Game> = GAME.get().ok_or(anyhow!(""))?;
	let game: RwLockReadGuard<'_, Game> = game.read();
	Ok(game
		.room
		.to_array()
		.into_iter()
		.map(|(key, value): (&String, &String)| -> (String, String) {
			(key.clone(), value.clone())
		})
		.collect())
}

pub async fn server_args () -> Result<(String, String), Error> {
	let game: &RwLock<Game> = GAME.get().ok_or(anyhow!(""))?;
	let game: RwLockReadGuard<'_, Game> = game.read();
	let i18n: &str = game.system.i18n();
	let array: [&str; 2] = ["./expansions", "./"];
	let pack: String = game.pack
		.iter()
		.filter_map(|i: (&String, &GamePack)| {
			if i.1.on && !array.contains(&i.0.as_str()) {
				Some(i.0.as_str())
			} else {
				None
			}
		})
		.collect::<Vec<&str>>()
		.join("/");
	Ok((i18n.to_owned(), pack))
}

pub async fn hash () -> Result<Vec<u8>, Error> {
	let game: &RwLock<Game> = GAME.get().ok_or(anyhow!(""))?;
	let game: RwLockReadGuard<'_, Game> = game.read();
	let path: &PathBuf = PATH.get().ok_or(anyhow!("get path error"))?;
	let hash: &String = game.resource.recognizer()
		.get("hash").ok_or(anyhow!("no hash data"))?;
	let path: PathBuf = path
		.join("recognizer")
		.join(hash);
	Ok(read(path)?)
}

pub async fn spine (id: u32) -> Result<SpineItem, Error> {
	let game: &RwLock<Game> = GAME.get().ok_or(anyhow!(""))?;
	let game: RwLockReadGuard<'_, Game> = game.read();
	let path: &PathBuf = PATH.get().ok_or(anyhow!("get path error"))?;
	let path: PathBuf = path
		.join("textures")
		.join("spine");
	let spine: SpineItem = game.spine
		.get(id, path)
		.ok_or(anyhow!("get spine error"))?;
	Ok(spine)
}