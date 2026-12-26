extends RefCounted

const NAMES = {
	"fireball": "Fireball",
	"freeze": "Freeze",
	"barrier": "Barrier",
	"heal": "Heal",
	"teleport": "Teleport",
	"magic_shot": "Magic Shot",
	"orbit": "Orbit Blade",
	"melee": "Manual Melee",
	"dash": "Dash",
	"emergency": "Emergency Reflection",
	"recall_pulse": "Recall Pulse"
}

var records: Dictionary = {}
var orbit_seconds: Array[float] = [0.0, 0.0, 0.0, 0.0]
var normal_damage: float = 0.0
var recall_damage: float = 0.0
var healing: float = 0.0
var frozen_enemies: int = 0


func _init():
	for key in NAMES:
		records[key] = {
			"uses": 0,
			"mp": 0.0,
			"damage": 0.0,
			"bullets": 0
		}


func use(key: String, cost: float, count: int = 1):
	records[key]["uses"] += count
	records[key]["mp"] += cost


func hit(key: String, amount: float):
	records[key]["damage"] += amount


func block(key: String):
	records[key]["bullets"] += 1
