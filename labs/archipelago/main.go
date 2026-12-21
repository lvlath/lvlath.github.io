package main

import (
	"context"
	"fmt"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/lvlath/go/graph/bfs"
	"github.com/lvlath/go/graph/core"
	"github.com/lvlath/go/graph/dfs"
)

type Coord struct {
	R, C int
}

type IslandWitness struct {
	MaxArea         int
	Converted       []Coord
	InitialIslands  int
	CanonicalStates int
	BFSHopRadius    int
	DFSFinishOrder  []string
	CycleWitnesses  [][]string
}

func cellID(r, c int) string {
	return fmt.Sprintf("r%04dc%04d", r, c)
}

func parseCellID(id string) Coord {
	cPos := strings.IndexByte(id, 'c')
	r, _ := strconv.Atoi(id[1:cPos])
	c, _ := strconv.Atoi(id[cPos+1:])
	return Coord{R: r, C: c}
}

func buildLandGraph(grid [][]int) (*core.Graph, int, error) {
	g, err := core.NewGraph(core.WithDirected(false))
	if err != nil {
		return nil, 0, err
	}
	rows := len(grid)
	if rows == 0 {
		return g, 0, nil
	}
	cols := len(grid[0])
	landCount := 0

	for r := 0; r < rows; r++ {
		for c := 0; c < cols; c++ {
			if grid[r][c] != 1 {
				continue
			}
			landCount++
			if err = g.AddVertex(cellID(r, c)); err != nil {
				return nil, 0, err
			}
		}
	}

	for r := 0; r < rows; r++ {
		for c := 0; c < cols; c++ {
			if grid[r][c] != 1 {
				continue
			}
			u := cellID(r, c)
			if c+1 < cols && grid[r][c+1] == 1 {
				if _, err = g.AddEdge(u, cellID(r, c+1), 0); err != nil {
					return nil, 0, err
				}
			}
			if r+1 < rows && grid[r+1][c] == 1 {
				if _, err = g.AddEdge(u, cellID(r+1, c), 0); err != nil {
					return nil, 0, err
				}
			}
		}
	}
	return g, landCount, nil
}

func SolveIslandsWithLvlath(ctx context.Context, grid [][]int, resources int) (IslandWitness, error) {
	rows := len(grid)
	if rows == 0 || len(grid[0]) == 0 {
		return IslandWitness{}, nil
	}
	cols := len(grid[0])

	landGraph, landCount, err := buildLandGraph(grid)
	if err != nil {
		return IslandWitness{}, err
	}

	if landCount == 0 {
		k := resources
		if k > rows*cols {
			k = rows * cols
		}
		if k <= 0 {
			return IslandWitness{}, nil
		}
		finalGrid := make([][]int, rows)
		for r := range finalGrid {
			finalGrid[r] = make([]int, cols)
		}
		conv := make([]Coord, 0, k)
		for i := 0; i < k; i++ {
			r, c := i/cols, i%cols
			finalGrid[r][c] = 1
			conv = append(conv, Coord{R: r, C: c})
		}
		return verifyContinent(ctx, finalGrid, conv, 0, k, conv[0])
	}

	compRes, err := bfs.Components(ctx, landGraph)
	if err != nil {
		return IslandWitness{}, err
	}

	compOf := make([][]int, rows)
	for r := range compOf {
		compOf[r] = make([]int, cols)
		for c := range compOf[r] {
			compOf[r][c] = -1
		}
	}

	type compInfo struct {
		size          int
		waterFrontier []int
		seed          Coord
	}

	dirs := [][2]int{{-1, 0}, {0, -1}, {0, 1}, {1, 0}}
	comps := make([]compInfo, 0, compRes.Count)

	for cid, members := range compRes.Components {
		frontierSet := make(map[int]struct{})
		var first Coord
		for idx, id := range members {
			pt := parseCellID(id)
			if idx == 0 {
				first = pt
			}
			compOf[pt.R][pt.C] = cid
			for _, d := range dirs {
				nr, nc := pt.R+d[0], pt.C+d[1]
				if nr >= 0 && nr < rows && nc >= 0 && nc < cols && grid[nr][nc] == 0 {
					frontierSet[nr*cols+nc] = struct{}{}
				}
			}
		}
		frontier := make([]int, 0, len(frontierSet))
		for w := range frontierSet {
			frontier = append(frontier, w)
		}
		sort.Ints(frontier)
		comps = append(comps, compInfo{
			size:          len(members),
			waterFrontier: frontier,
			seed:          first,
		})
	}

	bestArea := 0
	bestSeed := comps[0].seed
	for _, cp := range comps {
		if cp.size > bestArea {
			bestArea = cp.size
			bestSeed = cp.seed
		}
	}
	if resources <= 0 {
		return verifyContinent(ctx, grid, nil, len(comps), 0, bestSeed)
	}

	adjComps := make(map[int][]int)
	adjWater := make(map[int][]int)
	for r := 0; r < rows; r++ {
		for c := 0; c < cols; c++ {
			if grid[r][c] != 0 {
				continue
			}
			idx := r*cols + c
			cSet := make(map[int]struct{})
			var wNbrs []int
			for _, d := range dirs {
				nr, nc := r+d[0], c+d[1]
				if nr < 0 || nr >= rows || nc < 0 || nc >= cols {
					continue
				}
				if grid[nr][nc] == 1 {
					cSet[compOf[nr][nc]] = struct{}{}
				} else {
					wNbrs = append(wNbrs, nr*cols+nc)
				}
			}
			cList := make([]int, 0, len(cSet))
			for cid := range cSet {
				cList = append(cList, cid)
			}
			sort.Ints(cList)
			sort.Ints(wNbrs)
			adjComps[idx] = cList
			adjWater[idx] = wNbrs
		}
	}

	var bestConverted []int
	seenStates := make(map[string]struct{})
	canonicalStates := 0

	canonicalKey := func(nums []int) string {
		var sb strings.Builder
		for i, v := range nums {
			if i > 0 {
				sb.WriteByte(',')
			}
			sb.WriteString(strconv.Itoa(v))
		}
		return sb.String()
	}

	upperBoundGain := func(used map[int]bool, rem int) int {
		if rem <= 0 {
			return 0
		}
		maxComps := 3*rem + 1
		unused := make([]int, 0, len(comps))
		for cid, cp := range comps {
			if !used[cid] {
				unused = append(unused, cp.size)
			}
		}
		sort.Sort(sort.Reverse(sort.IntSlice(unused)))
		gain := rem
		for i := 0; i < len(unused) && i < maxComps; i++ {
			gain += unused[i]
		}
		return gain
	}

	var search func(used map[int]bool, frontier map[int]struct{}, curArea, rem int, conv []int) error
	search = func(used map[int]bool, frontier map[int]struct{}, curArea, rem int, conv []int) error {
		select {
		case <-ctx.Done():
			return ctx.Err()
		default:
		}

		sortedFrontier := make([]int, 0, len(frontier))
		for w := range frontier {
			sortedFrontier = append(sortedFrontier, w)
		}
		sort.Ints(sortedFrontier)

		for _, w := range sortedFrontier {
			nextConv := make([]int, len(conv)+1)
			copy(nextConv, conv)
			nextConv[len(conv)] = w
			sort.Ints(nextConv)

			key := canonicalKey(nextConv)
			if _, ok := seenStates[key]; ok {
				continue
			}
			seenStates[key] = struct{}{}
			canonicalStates++

			nextArea := curArea + 1
			var newlyMerged []int
			for _, cid := range adjComps[w] {
				if !used[cid] {
					newlyMerged = append(newlyMerged, cid)
					nextArea += comps[cid].size
				}
			}

			if nextArea > bestArea {
				bestArea = nextArea
				bestConverted = append([]int(nil), nextConv...)
				bestSeed = Coord{R: w / cols, C: w % cols}
			}

			if rem > 1 {
				nextUsed := make(map[int]bool, len(used)+len(newlyMerged))
				for k, v := range used {
					nextUsed[k] = v
				}
				for _, cid := range newlyMerged {
					nextUsed[cid] = true
				}
				if nextArea+upperBoundGain(nextUsed, rem-1) <= bestArea {
					continue
				}

				nextConvSet := make(map[int]bool, len(nextConv))
				for _, x := range nextConv {
					nextConvSet[x] = true
				}
				nextFrontier := make(map[int]struct{}, len(frontier))
				for fw := range frontier {
					if fw != w {
						nextFrontier[fw] = struct{}{}
					}
				}
				for _, wn := range adjWater[w] {
					if !nextConvSet[wn] {
						nextFrontier[wn] = struct{}{}
					}
				}
				for _, cid := range newlyMerged {
					for _, fw := range comps[cid].waterFrontier {
						if !nextConvSet[fw] {
							nextFrontier[fw] = struct{}{}
						}
					}
				}
				if err = search(nextUsed, nextFrontier, nextArea, rem-1, nextConv); err != nil {
					return err
				}
			}
		}
		return nil
	}

	compOrder := make([]int, len(comps))
	for i := range compOrder {
		compOrder[i] = i
	}
	sort.Slice(compOrder, func(i, j int) bool {
		if comps[compOrder[i]].size != comps[compOrder[j]].size {
			return comps[compOrder[i]].size > comps[compOrder[j]].size
		}
		return compOrder[i] < compOrder[j]
	})

	for _, cid := range compOrder {
		used := map[int]bool{cid: true}
		front := make(map[int]struct{}, len(comps[cid].waterFrontier))
		for _, w := range comps[cid].waterFrontier {
			front[w] = struct{}{}
		}
		if err = search(used, front, comps[cid].size, resources, nil); err != nil {
			return IslandWitness{}, err
		}
	}

	finalGrid := make([][]int, rows)
	for r := 0; r < rows; r++ {
		finalGrid[r] = append([]int(nil), grid[r]...)
	}
	convCoords := make([]Coord, 0, len(bestConverted))
	for _, idx := range bestConverted {
		r, c := idx/cols, idx%cols
		finalGrid[r][c] = 1
		convCoords = append(convCoords, Coord{R: r, C: c})
	}

	return verifyContinent(ctx, finalGrid, convCoords, len(comps), canonicalStates, bestSeed)
}

func verifyContinent(
	ctx context.Context,
	finalGrid [][]int,
	converted []Coord,
	initIslands int,
	states int,
	seed Coord,
) (IslandWitness, error) {
	finalGraph, _, err := buildLandGraph(finalGrid)
	if err != nil {
		return IslandWitness{}, err
	}
	seedID := cellID(seed.R, seed.C)

	bfsRes, err := bfs.BFS(finalGraph, seedID, bfs.WithContext(ctx))
	if err != nil {
		return IslandWitness{}, err
	}
	maxHop := 0
	for _, d := range bfsRes.Depth {
		if d > maxHop {
			maxHop = d
		}
	}

	dfsRes, err := dfs.DFS(finalGraph, seedID, dfs.WithContext(ctx))
	if err != nil {
		return IslandWitness{}, err
	}

	cycRes, err := dfs.DetectCyclesContext(ctx, finalGraph)
	if err != nil {
		return IslandWitness{}, err
	}

	return IslandWitness{
		MaxArea:         len(bfsRes.Order),
		Converted:       converted,
		InitialIslands:  initIslands,
		CanonicalStates: states,
		BFSHopRadius:    maxHop,
		DFSFinishOrder:  dfsRes.Order,
		CycleWitnesses:  cycRes.Cycles,
	}, nil
}

func main() {
	ctx := context.Background()
	for i, tc := range Input2dData {
		start := time.Now()
		w, err := SolveIslandsWithLvlath(ctx, tc.Terrain, tc.Resources)
		if err != nil {
			panic(err)
		}
		fmt.Printf(
			"Case #%d (K=%d): MaxArea=%d | Islands=%d | States=%d | HopRadius=%d | Cycles=%d | Bridges=%v | %v\n",
			i+1, tc.Resources, w.MaxArea, w.InitialIslands, w.CanonicalStates,
			w.BFSHopRadius, len(w.CycleWitnesses), w.Converted, time.Since(start),
		)
	}
}
