package main

import "testing"

func TestValidSlug(t *testing.T) {
	for _, s := range []string{"titanic", "digit-recognizer", "vegetable-price", "a1"} {
		if !validSlug(s) {
			t.Errorf("%q は使えるはず", s)
		}
	}
	// 形が不正なものと、画面の固定のパス（/login・/manage・/api）と同じ名前
	for _, s := range []string{"", "Titanic", "-x", "a_b", "a/b", "login", "manage", "api"} {
		if validSlug(s) {
			t.Errorf("%q は使えないはず", s)
		}
	}
}
