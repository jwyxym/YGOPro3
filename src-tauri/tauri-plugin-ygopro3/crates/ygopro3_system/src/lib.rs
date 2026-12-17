use anyhow::Error;
use serde::{Serialize, Deserialize};
use basic_toml::{from_str, to_string};
use std::collections::BTreeMap;

#[derive(Deserialize, Serialize, Clone, Debug)]
pub struct System {
	string: BTreeMap<String, String>,
	boolean: BTreeMap<String, bool>,
	number: BTreeMap<String, f64>,
	array: BTreeMap<String, Vec<String>>
}

impl System {
	pub fn new (text: String) -> Self {
		from_str::<Self>(&text).unwrap_or(Self::default())
	}
	pub fn default () -> Self {
		Self {
			string: BTreeMap::new(),
			boolean: BTreeMap::new(),
			number: BTreeMap::new(),
			array: BTreeMap::new()
		}
	}
	pub fn to_string (&self) -> String {
		to_string(&self)
			.unwrap_or(to_string(&Self::default())
				.unwrap_or(String::from(""))
			)
	}
	pub fn to_array (&self) -> (Vec<(&String, &String)>, Vec<(&String, &bool)>, Vec<(&String, &f64)>, Vec<(&String, &Vec<String>)>) {
		(
			self.string.iter().collect(),
			self.boolean.iter().collect(),
			self.number.iter().collect(),
			self.array.iter().collect()
		)
	}
	pub fn array (&self) -> &BTreeMap<String, Vec<String>> {
		&self.array
	}
	pub fn string (&self) -> &BTreeMap<String, String> {
		&self.string
	}
	pub fn i18n (&self) -> &str {
		self.string
			.get("I18N")
			.map(String::as_str)
			.unwrap_or("zh-CN")
	}
	pub fn boolean (&self) -> &BTreeMap<String, bool> {
		&self.boolean
	}
	pub fn number (&self) -> &BTreeMap<String, f64> {
		&self.number
	}
	pub fn set (&mut self, key: String, ct: i8, value: String) -> Result<(), Error> {
		Ok(match ct {
			0 => {
				let v: String = serde_json::from_str(&value)?;
				self.string.insert(key, v);
			}
			1 => {
				let v: bool = serde_json::from_str(&value)?;
				self.boolean.insert(key, v);
			}
			2 => {
				let v: f64 = serde_json::from_str(&value)?;
				self.number.insert(key, v);
			}
			3 => {
				let v: Vec<String> = serde_json::from_str(&value)?;
				self.array.insert(key, v);
			}
			_ => ()
		})
	}
	pub fn init (mut self) -> Self {
		["LOADING_EXPANSION", "EXTEND", "DGLAB_WAVEFORM"]
			.into_iter().for_each(|i| {
				self.array
					.entry(String::from(i))
					.or_insert(Vec::new());
			});
		[
			"HIDDEN_NAME",
			"HIDDEN_CHAT",
			"SINGLE_RPS",
			"SINGLE_NO_SHUFFLE",
			"SINGLE_NO_CHK",
			"P2P",
			"SPINE",
			"PLUGIN_GET",
			"PLUGIN_POST",
			"PLUGIN_PUT",
			"PLUGIN_PATCH",
			"PLUGIN_DELETE",
			"PLUGIN_HEAD",
			"PLUGIN_OPTIONS"
		]
			.into_iter().for_each(|i| {
				self.boolean
					.entry(String::from(i))
					.or_insert(false);
			});
		[
			"DELETE_YPK",
			"DELETE_REPLAY",
			"DELETE_DECK",
			"EXIT_DECK",
			"SWAP_BUTTON",
			"SORT_DECK",
			"DISRUPT_DECK",
			"CLEAR_DECK",
			"EXIT_SERVER",
			"SURRENDER",
			"DGLAB_SCRIPT",
			"CLICK_EFFECT"
		]
			.into_iter().for_each(|i| {
				self.boolean
					.entry(String::from(i))
					.or_insert(true);
			});

		[
			"CT_VOICE_SOUND_EFFECT",
			"CT_VOICE_BGM"
		]
			.into_iter().for_each(|i| {
				self.number
					.entry(String::from(i))
					.or_insert(0.2);
			});
			
		self.number
			.entry(String::from("SINGLE_START_LP"))
			.or_insert(8000.0);
		self.number
			.entry(String::from("SINGLE_START_HAND"))
			.or_insert(5.0);
		self.number
			.entry(String::from("SINGLE_DRAW"))
			.or_insert(1.0);
		self.number
			.entry(String::from("CT_FRAME"))
			.or_insert(0.0);
		self.number
			.entry(String::from("CT_CARD"))
			.or_insert(3.0);
		self.number
			.entry(String::from("CT_DECK_MAIN"))
			.or_insert(60.0);
		self.number
			.entry(String::from("CT_DECK_EX"))
			.or_insert(15.0);
		self.number
			.entry(String::from("CT_DECK_SIDE"))
			.or_insert(15.0);
		self.number
			.entry(String::from("CT_DOWNLOADCHUNKS_RETRIES"))
			.or_insert(8.0);
		self.number
			.entry(String::from("CT_DGLAB_MIN_TIME"))
			.or_insert(1.0);
		self.number
			.entry(String::from("CT_DGLAB_MAX_TIME"))
			.or_insert(4.0);
		self.number
			.entry(String::from("CT_DGLAB_RATIO_TIME"))
			.or_insert(2000.0);
		self.number
			.entry(String::from("CT_DGLAB_MIN_INTENSITY"))
			.or_insert(10.0);
		self.number
			.entry(String::from("CT_DGLAB_MAX_INTENSITY"))
			.or_insert(40.0);
		self.number
			.entry(String::from("CT_DGLAB_RATIO_INTENSITY"))
			.or_insert(200.0);
		#[cfg(not(target_os = "android"))]
		{
			self.number
				.entry(String::from("CT_DECK_PRELINE"))
				.or_insert(10.0);
			self.number
				.entry(String::from("CT_SIDE_PRELINE"))
				.or_insert(15.0);
		}
		#[cfg(target_os = "android")]
		{
			self.number
				.entry(String::from("CT_DECK_PRELINE"))
				.or_insert(6.0);
			self.number
				.entry(String::from("CT_SIDE_PRELINE"))
				.or_insert(9.0);
		}
		self.number
			.entry(String::from("CT_ABOUT_PRELINE"))
			.or_insert(10.0);
		[
			"CT_AVATAR_SELF",
			"CT_AVATAR_OPPO",
			"CT_AVATAR_SERVER",
			"CT_AVATAR_WATCHER"
		]
			.into_iter().for_each(|i| {
				self.number
					.entry(String::from(i))
					.or_insert(0.0);
			});
		["SERVER_PLAYER_NAME", "SERVER_ADDRESS", "SERVER_PASS", "DGLAB_SERVER", "SINGLE_LFLIST"]
			.into_iter().for_each(|i| {
				self.string
					.entry(String::from(i))
					.or_insert(String::from(""));
			});
		{
			let split: &mut String = self.string
				.entry(String::from("SEARCH_SPLIT"))
				.or_insert(String::from("%%"));
			if split.is_empty() {
				*split = String::from("%%");
			}
		}
		self.string
			.entry(String::from("P2P_SERVER"))
			.or_insert(String::from("https://p2p.ygopro3.cn"));
		let i18n: &mut String = self.string
			.entry(String::from("I18N"))
			.or_insert(String::from("zh-CN"));
		if !["zh-CN", "ko-KR", "ja-JP", "en-US", "zh-TW"].contains(&i18n.as_str()) {
			*i18n = String::from("zh-CN");
		}
		self
	}
}