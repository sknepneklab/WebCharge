# The engine alone. It needs only a C++17 compiler and no library.
# The same file builds it natively and, through emcmake, for WebAssembly.

cmake_minimum_required(VERSION 3.16)
project(WebCharge CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
if(NOT CMAKE_BUILD_TYPE)
  set(CMAKE_BUILD_TYPE Release)
endif()

set(SRC ${CMAKE_CURRENT_SOURCE_DIR}/engine/src)
add_library(webcharge STATIC ${SRC}/coulomb.cpp ${SRC}/ions.cpp ${SRC}/radial.cpp ${SRC}/plane.cpp)
target_include_directories(webcharge PUBLIC ${SRC})
target_compile_options(webcharge PUBLIC -Wall -Wextra $<$<CONFIG:Release>:-O3> -fno-math-errno)

if(EMSCRIPTEN)
  target_compile_options(webcharge PUBLIC -fwasm-exceptions -msimd128)
  target_link_options(webcharge PUBLIC -fwasm-exceptions -sALLOW_MEMORY_GROWTH=1 -sSTACK_SIZE=1MB)
endif()

enable_testing()
add_executable(engine_tests engine/tests/test_engine.cpp)
target_link_libraries(engine_tests webcharge)
add_test(NAME engine COMMAND engine_tests)

if(EMSCRIPTEN)
  target_link_options(engine_tests PRIVATE -sEXIT_RUNTIME=1)
  # The module for the web page: webcharge.mjs and webcharge.wasm
  add_executable(webcharge_module engine/bindings/bindings.cpp)
  set_target_properties(webcharge_module PROPERTIES OUTPUT_NAME webcharge SUFFIX .mjs)
  target_link_libraries(webcharge_module webcharge embind)
  target_link_options(webcharge_module PRIVATE
    -sMODULARIZE=1 -sEXPORT_ES6=1 -sEXPORT_NAME=createWebCharge -sENVIRONMENT=web,worker,node -sFILESYSTEM=0)
endif()
